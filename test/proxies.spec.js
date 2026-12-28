import assert from "node:assert/strict";
import http from "node:http";
import { afterEach, beforeEach, describe, it } from "node:test";
import { errors as undiciErrors } from "undici";
import Config from "../src/config.js";
import { fetch, proxies } from "../src/proxies.js";
import { mocks } from "./index.spec.js";

describe("proxies", () => {
  beforeEach(() => {
    mocks.reset();
  });

  describe("fetch", () => {
    it("returns a custom fetch function when a proxy is configured", async () => {
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("proxy", "https://example.com");
      mocks.inputs.set("token", "xoxb-example");
      const config = new Config(mocks.core);
      const fetchFn = fetch(config);
      assert.equal(typeof fetchFn, "function");
    });

    it("dispatches requests through the proxy with correct request handler", async () => {
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("proxy", "http://127.0.0.1:1");
      mocks.inputs.set("token", "xoxb-example");
      mocks.fetch.mock.restore();
      const config = new Config(mocks.core);
      const fetchFn = fetch(config);
      await assert.rejects(
        // ".invalid" is reserved by RFC 2606 to never resolve.
        fetchFn("https://slack-github-action.invalid/api/chat.postMessage", {
          method: "POST",
        }),
        (err) => {
          assert.ok(!(err.cause instanceof undiciErrors.InvalidArgumentError));
          return true;
        },
      );
    });

    describe("when sent", () => {
      let received;
      let server;

      beforeEach(async () => {
        received = {};
        server = http.createServer((req, res) => {
          const chunks = [];
          req.on("data", (chunk) => chunks.push(chunk));
          req.on("end", () => {
            received.host = req.headers.host;
            received.type = req.headers["content-type"];
            received.body = Buffer.concat(chunks).toString();
            res.end("{}");
          });
        });
        server.on("connect", (req, socket, head) => {
          received.tunnel = req.url;
          socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          socket.unshift(head);
          server.emit("connection", socket);
        });

        return new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      });

      afterEach(() => {
        server.closeAllConnections();
        server.close();
      });

      /**
      * @see {@link https://github.com/slackapi/slack-github-action/pull/675}
      */
      it("sends form data through the proxy as a multipart body", async () => {
        mocks.inputs.set("method", "files.uploadV2");
        mocks.inputs.set("proxy", `http://127.0.0.1:${server.address().port}`);
        mocks.inputs.set("token", "xoxb-example");
        mocks.fetch.mock.restore();
        mocks.fs.readFileSync.mock.restore();
        const config = new Config(mocks.core);
        const fetchFn = fetch(config);
        const body = new FormData();
        body.append("file", new Blob(["example"]), "example.txt");
        await fetchFn("http://slack-github-action.invalid/upload", {
          method: "POST",
          body,
        });
        assert.equal(received.host, "slack-github-action.invalid");
        assert.match(received.type, /^multipart\/form-data; boundary=/);
        assert.match(received.body, /filename="example.txt"[\s\S]*example/);
      });
    });

    it("returns undefined when no proxy is configured", async () => {
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("token", "xoxb-example");
      const config = new Config(mocks.core);
      const fetchFn = fetch(config);
      assert.equal(fetchFn, undefined);
    });

    it("fails to configure a fetch with an invalid proxied url", () => {
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("proxy", "not-a-url");
      mocks.inputs.set("token", "xoxb-example");
      const config = new Config(mocks.core);
      assert.throws(() => fetch(config), {
        message: "Failed to configure the HTTPS proxy",
        name: "SlackError",
      });
    });
  });

  describe("dispatcher", () => {
    it("returns no dispatcher when a proxy is not configured", async () => {
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      const config = new Config(mocks.core);
      const dispatcher = proxies(config, config.inputs.webhook);
      assert.equal(dispatcher, undefined);
    });

    it("skips proxying a non-https destination altogether", async () => {
      mocks.inputs.set("webhook", "http://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      mocks.inputs.set("proxy", "https://example.com");
      const config = new Config(mocks.core);
      const dispatcher = proxies(config, config.inputs.webhook);
      assert.equal(dispatcher, undefined);
    });

    it("returns a proxy dispatcher for the provided https proxy", async () => {
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      mocks.inputs.set("proxy", "https://example.com");
      const config = new Config(mocks.core);
      const dispatcher = proxies(config, config.inputs.webhook);
      assert.ok(dispatcher);
    });

    it("returns a proxy dispatcher for http proxies", async () => {
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      mocks.inputs.set("proxy", "http://example.com");
      const config = new Config(mocks.core);
      const dispatcher = proxies(config, config.inputs.webhook);
      assert.ok(dispatcher);
    });

    it("fails to configure a dispatcher with an invalid proxied url", () => {
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      mocks.inputs.set("proxy", "https://");
      const config = new Config(mocks.core);
      assert.throws(() => proxies(config, config.inputs.webhook), {
        message: "Failed to configure the HTTPS proxy",
        name: "SlackError",
      });
    });

    it("fails to configure a dispatcher with an unknown url protocol", () => {
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      mocks.inputs.set("proxy", "ssh://example.com");
      const config = new Config(mocks.core);
      assert.throws(() => proxies(config, config.inputs.webhook), {
        message: "Unsupported URL protocol: ssh://example.com",
        name: "SlackError",
      });
    });
  });
});
