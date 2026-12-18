import { afterEach, describe, expect, it, vi } from "vitest";
import { getRequestOrigin } from "@/lib/config/environment";
import { getOutlookStorageSummary } from "./mail-settings";

describe("getOutlookStorageSummary", () => {
	afterEach(() => {
		vi.clearAllMocks();
		vi.restoreAllMocks();
	});

	it("reads folder counts and PR_MESSAGE_SIZE_EXTENDED sizes across pages without querying mailboxSettings", async () => {
		const fetchMock = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						value: [
							{
								id: "inbox",
								displayName: "Inbox",
								totalItemCount: 12,
								singleValueExtendedProperties: [
									{ id: "Long 0xe08", value: "2048" },
								],
							},
						],
						"@odata.nextLink":
							"https://graph.microsoft.com/v1.0/me/mailFolders?$skiptoken=abc",
					}),
					{ status: 200 },
				),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						value: [
							{
								id: "sent",
								displayName: "Sent Items",
								totalItemCount: 3,
								singleValueExtendedProperties: [
									{ id: "Long 0x0E08", value: "1024" },
								],
							},
							{
								id: "empty-prop",
								displayName: "Archive",
								totalItemCount: 0,
								singleValueExtendedProperties: [
									{ id: "Long 0xe08", value: "" },
								],
							},
						],
					}),
					{ status: 200 },
				),
			);

		const summary = await getOutlookStorageSummary("token-123");

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain(
			"mailboxSettings",
		);
		expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
			"singleValueExtendedProperties",
		);
		expect(summary).toEqual({
			usedBytes: 3072,
			quotaBytes: null,
			folders: [
				{ id: "inbox", name: "Inbox", messageCount: 12, sizeBytes: 2048 },
				{ id: "sent", name: "Sent Items", messageCount: 3, sizeBytes: 1024 },
				{ id: "empty-prop", name: "Archive", messageCount: 0, sizeBytes: null },
			],
		});
	});

	it("falls back to counts-only when Graph rejects the extended property expand with 400", async () => {
		const fetchMock = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: { code: "BadRequest" } }), {
					status: 400,
				}),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						value: [
							{ id: "inbox", displayName: "Inbox", totalItemCount: 7 },
						],
					}),
					{ status: 200 },
				),
			);

		const summary = await getOutlookStorageSummary("token-123");

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(String(fetchMock.mock.calls[1]?.[0])).not.toContain("$expand");
		expect(summary).toEqual({
			usedBytes: null,
			quotaBytes: null,
			folders: [{ id: "inbox", name: "Inbox", messageCount: 7, sizeBytes: null }],
		});
	});

	it("rethrows non-400 errors such as 401", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
			new Response("Unauthorized", { status: 401 }),
		);

		await expect(getOutlookStorageSummary("expired")).rejects.toMatchObject({
			status: 401,
		});
	});
});

describe("getRequestOrigin", () => {
	it("prefers nextUrl.origin over configured app URL", () => {
		const origin = getRequestOrigin({
			url: "http://localhost:3000/api/auth/callback/microsoft?code=1",
			nextUrl: { origin: "http://localhost:3000", protocol: "http:" },
		});
		expect(origin).toBe("http://localhost:3000");
	});

	it("falls back to parsing request.url when nextUrl is absent", () => {
		const origin = getRequestOrigin({
			url: "https://www.caalmsolutions.com/api/auth/callback/microsoft",
		});
		expect(origin).toBe("https://www.caalmsolutions.com");
	});
});
