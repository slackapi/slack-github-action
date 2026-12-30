import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import webapi from "@slack/web-api";
import webhook from "@slack/webhook";
import Config from "../src/config.js";
import SlackError from "../src/errors.js";
import send from "../src/send.js";
import { mocks } from "./index.spec.js";

/**
 * Confirm values from the action input or environment variables are gathered
 * or errors are thrown for invalid inputs.
 *
 * An assumption is made around these same checks and parsings being done for
 * each collection of configurations, but only the edge cases of checks are done
 * here.
 */
describe("config", () => {
  beforeEach(() => {
    mocks.reset();
  });

  describe("inputs", () => {
    it("valid values are collected from the action inputs", async () => {
      mocks.inputs.set("api", "http://localhost:8080");
      mocks.booleanInputs.set("errors", true);
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("payload", '"hello": "world"');
      mocks.inputs.set("proxy", "https://example.com");
      mocks.inputs.set("retries", "0");
      mocks.inputs.set("token", "xoxb-example");
      const config = new Config(mocks.core);
      assert.equal(config.inputs.api, "http://localhost:8080");
      assert.equal(config.inputs.errors, true);
      assert.equal(config.inputs.method, "chat.postMessage");
      assert.equal(config.inputs.payload, '"hello": "world"');
      assert.equal(config.inputs.proxy, "https://example.com");
      assert.equal(config.inputs.retries, config.Retries.ZERO);
      assert.equal(config.inputs.token, "xoxb-example");
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "xoxb-example",
        ),
      );
    });

    it("allows token environment variables with a webhook", async () => {
      process.env.SLACK_TOKEN = "xoxb-example";
      mocks.inputs.set("webhook", "https://example.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      const config = new Config(mocks.core);
      assert.equal(config.inputs.token, "xoxb-example");
      assert.equal(config.inputs.webhook, "https://example.com");
      assert.equal(config.inputs.webhookType, "incoming-webhook");
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "xoxb-example",
        ),
      );
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "https://example.com",
        ),
      );
    });

    it("allows webhook environment variables with a token", async () => {
      process.env.SLACK_WEBHOOK_URL = "https://example.com";
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("token", "xoxb-example");
      const config = new Config(mocks.core);
      assert.equal(config.inputs.method, "chat.postMessage");
      assert.equal(config.inputs.token, "xoxb-example");
      assert.equal(config.inputs.webhook, "https://example.com");
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "xoxb-example",
        ),
      );
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "https://example.com",
        ),
      );
    });

    it("errors when both the token and webhook is provided", () => {
      mocks.inputs.set("token", "xoxb-example");
      mocks.inputs.set("webhook", "https://example.com");
      assert.throws(
        () => new Config(mocks.core),
        (err) => {
          assert.ok(err instanceof SlackError);
          assert.equal(
            err.message,
            "Invalid input! Either the token or webhook is required - not both.",
          );
          assert.ok(
            mocks.core.setSecret.mock.calls.some(
              (call) => call.arguments[0] === "xoxb-example",
            ),
          );
          assert.ok(
            mocks.core.setSecret.mock.calls.some(
              (call) => call.arguments[0] === "https://example.com",
            ),
          );
          return true;
        },
      );
    });

    it("errors if the method is provided without a token", () => {
      mocks.inputs.set("method", "chat.postMessage");
      assert.throws(() => new Config(mocks.core), {
        message:
          "Missing input! A token must be provided to use the method decided.",
        name: "SlackError",
      });
    });

    it("errors if neither the token or webhook is provided", () => {
      assert.throws(() => new Config(mocks.core), {
        message:
          "Missing input! Either a method or webhook is required to take action.",
        name: "SlackError",
      });
    });

    it("errors if a webhook is provided without the type", () => {
      mocks.inputs.set("webhook", "https://example.com");
      assert.throws(() => new Config(mocks.core), {
        message:
          "Missing input! The webhook type must be 'incoming-webhook' or 'webhook-trigger'.",
        name: "SlackError",
      });
    });

    it("errors if the webhook type does not match techniques", () => {
      mocks.inputs.set("webhook", "https://example.com");
      mocks.inputs.set("webhook-type", "post");
      assert.throws(() => new Config(mocks.core), {
        message:
          "Invalid input! The webhook type must be 'incoming-webhook' or 'webhook-trigger'.",
        name: "SlackError",
      });
    });
  });

  describe("instrument", () => {
    const originalWebapi = Object.getOwnPropertyDescriptor(
      webapi,
      "addAppMetadata",
    );
    const originalWebhook = Object.getOwnPropertyDescriptor(
      webhook,
      "addAppMetadata",
    );

    afterEach(() => {
      Object.defineProperty(webapi, "addAppMetadata", originalWebapi);
      Object.defineProperty(webhook, "addAppMetadata", originalWebhook);
    });

    it("adds metadata to webapi with package name and version", () => {
      const stub = mock.fn();
      Object.defineProperty(webapi, "addAppMetadata", {
        value: stub,
        configurable: true,
      });
      mocks.inputs.set("method", "chat.postMessage");
      mocks.inputs.set("token", "xoxb-example");
      new Config(mocks.core);
      assert.equal(stub.mock.callCount(), 1);
      const { name, version } = stub.mock.calls[0].arguments[0];
      assert.equal(name, "@slack/slack-github-action");
      assert.ok(version);
    });

    it("adds metadata to webhook with package name and version", () => {
      const stub = mock.fn();
      Object.defineProperty(webhook, "addAppMetadata", {
        value: stub,
        configurable: true,
      });
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      new Config(mocks.core);
      assert.equal(stub.mock.callCount(), 1);
      const { name, version } = stub.mock.calls[0].arguments[0];
      assert.equal(name, "@slack/slack-github-action");
      assert.ok(version);
    });
  });

  describe("mask", () => {
    it("treats the provided token as a secret", async () => {
      mocks.inputs.set("token", "xoxb-example");
      await assert.rejects(
        () => send(mocks.core),
        (_) => {
          assert.ok(
            mocks.core.setSecret.mock.calls.some(
              (call) => call.arguments[0] === "xoxb-example",
            ),
          );
          return true;
        },
      );
    });

    it("treats the provided webhook as a secret", async () => {
      mocks.inputs.set("webhook", "https://slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      await send(mocks.core);
      assert.ok(
        mocks.core.setSecret.mock.calls.some(
          (call) => call.arguments[0] === "https://slack.com",
        ),
      );
    });
  });

  describe("validate", () => {
    it('allow the "retries" option with lowercased space', async () => {
      mocks.webhook.incoming.mock.mockImplementation(async () => ({
        text: "LGTM",
      }));
      mocks.inputs.set("retries", " rapid ");
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      await send(mocks.core);
    });

    it("errors if an invalid retries option is provided", async () => {
      mocks.webhook.incoming.mock.mockImplementation(async () => ({
        text: "LGTM",
      }));
      mocks.inputs.set("retries", "FOREVER");
      mocks.inputs.set("webhook", "https://hooks.slack.com");
      mocks.inputs.set("webhook-type", "incoming-webhook");
      await assert.rejects(() => send(mocks.core), {
        message: 'Invalid input! An unknown "retries" value was used: FOREVER',
        name: "SlackError",
      });
    });
  });
});
