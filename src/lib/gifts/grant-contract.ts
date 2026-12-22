import { loadContractForOrg } from "@/lib/contracts/negotiation/contract-scope";
import { GRANT_CAPABLE_CONTRACT_TYPES } from "@/lib/funding/grant-fund";
import { GiftDomainError } from "./repository";

export { GRANT_CAPABLE_CONTRACT_TYPES };

export async function assertGrantContractForOrg(
	contractId: string,
	orgId: string,
): Promise<void> {
	try {
		const row = await loadContractForOrg(contractId, orgId);
		const contractType = String(row.contractType || "");
		if (!GRANT_CAPABLE_CONTRACT_TYPES.has(contractType)) {
			throw new GiftDomainError(
				"Contract must be a grant or donor-restriction type",
				400,
			);
		}
	} catch (error) {
		if (error instanceof GiftDomainError) throw error;
		throw new GiftDomainError("Contract not found", 400);
	}
}
