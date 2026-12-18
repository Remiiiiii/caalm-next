/**
 * Minimal SSOReady REST client (self-hosted or cloud). Same endpoints as the
 * official `ssoready` SDK: POST /v1/saml/redirect, POST /v1/saml/redeem,
 * GET /v1/scim/users, GET /v1/scim/groups. Bearer auth with an env API key.
 */

export const SSOREADY_DEFAULT_BASE_URL = "https://api.ssoready.com";

export class SsoReadyConfigError extends Error {
	constructor() {
		super("Single sign-on is not configured on this server yet.");
		this.name = "SsoReadyConfigError";
	}
}

export type SsoReadyOrgRef = {
	organizationId?: string | null;
	organizationExternalId?: string | null;
};

export type RedeemedSamlLogin = {
	email?: string;
	state?: string;
	attributes?: Record<string, string>;
	organizationId?: string;
	organizationExternalId?: string;
	samlFlowId?: string;
};

export type ScimUser = {
	id?: string;
	email?: string;
	deleted?: boolean;
	attributes?: Record<string, unknown>;
};

export type ScimGroup = {
	id?: string;
	displayName?: string;
	deleted?: boolean;
};

type FetchLike = typeof fetch;

export function getSsoReadyConfig(env: NodeJS.ProcessEnv = process.env): {
	apiKey: string;
	baseUrl: string;
} | null {
	const apiKey = env.SSOREADY_API_KEY?.trim();
	if (!apiKey) return null;
	const baseUrl = (
		env.SSOREADY_BASE_URL?.trim() || SSOREADY_DEFAULT_BASE_URL
	).replace(/\/+$/, "");
	return { apiKey, baseUrl };
}

function orgParams(ref: SsoReadyOrgRef): Record<string, string> {
	if (ref.organizationId) return { organizationId: ref.organizationId };
	if (ref.organizationExternalId) {
		return { organizationExternalId: ref.organizationExternalId };
	}
	throw new SsoReadyConfigError();
}

export function createSsoReadyClient(options?: {
	apiKey?: string;
	baseUrl?: string;
	fetchImpl?: FetchLike;
}) {
	const config =
		options?.apiKey !== undefined
			? {
					apiKey: options.apiKey,
					baseUrl: (options.baseUrl || SSOREADY_DEFAULT_BASE_URL).replace(
						/\/+$/,
						"",
					),
				}
			: getSsoReadyConfig();
	const doFetch = options?.fetchImpl ?? fetch;

	async function call<T>(
		method: "GET" | "POST",
		path: string,
		params: Record<string, string | undefined>,
	): Promise<T> {
		if (!config?.apiKey) throw new SsoReadyConfigError();
		const clean = Object.fromEntries(
			Object.entries(params).filter(([, v]) => v !== undefined && v !== ""),
		) as Record<string, string>;
		const url = new URL(`${config.baseUrl}${path}`);
		if (method === "GET") {
			for (const [k, v] of Object.entries(clean)) url.searchParams.set(k, v);
		}
		const response = await doFetch(url.toString(), {
			method,
			headers: {
				Authorization: `Bearer ${config.apiKey}`,
				"Content-Type": "application/json",
			},
			body: method === "POST" ? JSON.stringify(clean) : undefined,
			cache: "no-store",
		});
		if (!response.ok) {
			// Never pass vendor error bodies through to people
			throw new Error(`SSOReady ${path} failed with status ${response.status}`);
		}
		return (await response.json()) as T;
	}

	async function listAll<T>(
		path: string,
		key: "scimUsers" | "scimGroups",
		params: Record<string, string>,
	): Promise<T[]> {
		const all: T[] = [];
		let pageToken = "";
		for (let page = 0; page < 500; page++) {
			const result = await call<Record<string, unknown>>("GET", path, {
				...params,
				pageToken,
			});
			all.push(...(((result[key] as T[] | undefined) ?? []) as T[]));
			pageToken = String(result.nextPageToken ?? "");
			if (!pageToken) break;
		}
		return all;
	}

	return {
		isConfigured: () => Boolean(config?.apiKey),

		async getSamlRedirectUrl(ref: SsoReadyOrgRef, state?: string) {
			const result = await call<{ redirectUrl?: string }>(
				"POST",
				"/v1/saml/redirect",
				{ ...orgParams(ref), state },
			);
			if (!result.redirectUrl) throw new Error("SSOReady returned no URL");
			return result.redirectUrl;
		},

		redeemSamlAccessCode(samlAccessCode: string) {
			return call<RedeemedSamlLogin>("POST", "/v1/saml/redeem", {
				samlAccessCode,
			});
		},

		listScimUsers(ref: SsoReadyOrgRef, scimGroupId?: string) {
			return listAll<ScimUser>("/v1/scim/users", "scimUsers", {
				...orgParams(ref),
				...(scimGroupId ? { scimGroupId } : {}),
			});
		},

		listScimGroups(ref: SsoReadyOrgRef) {
			return listAll<ScimGroup>(
				"/v1/scim/groups",
				"scimGroups",
				orgParams(ref),
			);
		},
	};
}

export type SsoReadyClient = ReturnType<typeof createSsoReadyClient>;
