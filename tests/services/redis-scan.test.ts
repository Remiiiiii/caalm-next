import { describe, expect, it } from "vitest";
import { toRedisScan } from "@/lib/services/redis-cache";

describe("toRedisScan", () => {
	it("turns ^prefix regexes into a SCAN glob plus an exact filter", () => {
		const { glob, regex } = toRedisScan(
			"^rbac:userRoles:[^:]*u1[^:]*:org\\-a$",
		);
		expect(glob).toBe("rbac:userRoles:*");
		expect(regex?.test("rbac:userRoles:acct|u1:org-a")).toBe(true);
		expect(regex?.test("rbac:userRoles:u2:org-a")).toBe(false);
	});

	it("leaves globs alone", () => {
		expect(toRedisScan("calendar:events:*")).toEqual({
			glob: "calendar:events:*",
			regex: null,
		});
		expect(toRedisScan("^rbac:").glob).toBe("rbac:*");
	});
});
