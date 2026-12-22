import { Client, Users } from "node-appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";

/** Appwrite Users API with the server key (sessions for SSO, sign-outs). */
export function getAdminUsersApi(): Users {
	const client = new Client()
		.setEndpoint(appwriteConfig.endpointUrl)
		.setProject(appwriteConfig.projectId)
		.setKey(appwriteConfig.secretKey);
	return new Users(client);
}
