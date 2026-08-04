import { describe, expect, it } from "vitest";
import {
  canDeleteArticle,
  canEditArticle,
  canPublishArticle,
  canSubmitForPublishing,
  allowedStatusTransition,
} from "./permissions";

const admin = {
  id: "a1",
  email: "a@x.com",
  name: "Admin",
  role: "admin" as const,
  active: true,
};

const author = {
  id: "u1",
  email: "u@x.com",
  name: "Author",
  role: "author" as const,
  active: true,
};

const otherAuthor = {
  id: "u2",
  email: "o@x.com",
  name: "Other",
  role: "author" as const,
  active: true,
};

describe("permissions", () => {
  it("allows author to edit own draft only", () => {
    expect(canEditArticle(author, { status: "draft", createdBy: "u1" })).toBe(true);
    expect(canEditArticle(author, { status: "ready", createdBy: "u1" })).toBe(false);
    expect(canEditArticle(author, { status: "published", createdBy: "u1" })).toBe(false);
    expect(canEditArticle(author, { status: "draft", createdBy: "u2" })).toBe(false);
  });

  it("allows admin to edit any article", () => {
    expect(canEditArticle(admin, { status: "published", createdBy: "u1" })).toBe(true);
  });

  it("blocks authors from delete/publish", () => {
    expect(canDeleteArticle(author)).toBe(false);
    expect(canPublishArticle(author)).toBe(false);
    expect(canDeleteArticle(admin)).toBe(true);
    expect(canPublishArticle(admin)).toBe(true);
  });

  it("allows author to submit own draft", () => {
    expect(canSubmitForPublishing(author, { status: "draft", createdBy: "u1" })).toBe(true);
    expect(canSubmitForPublishing(otherAuthor, { status: "draft", createdBy: "u1" })).toBe(false);
    expect(allowedStatusTransition(author, { status: "draft", createdBy: "u1" }, "ready")).toBe(true);
    expect(allowedStatusTransition(author, { status: "draft", createdBy: "u1" }, "published")).toBe(
      false,
    );
  });
});
