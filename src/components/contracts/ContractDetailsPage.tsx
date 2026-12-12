"use client";

import { useRouter, useSearchParams } from "next/navigation";
import ContractPreviewSheet from "@/components/contracts/ContractPreviewSheet";
import type { UIFileDoc } from "@/types/files";

type ContractDetailsPageProps = {
	file: UIFileDoc;
};

export default function ContractDetailsPage({
	file,
}: ContractDetailsPageProps) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const fromAlert = searchParams?.get("fromAlert");
	const backLabel = fromAlert ? "Back to alert" : "Back to contracts";
	const onBack = fromAlert
		? () =>
				router.push(
					`/dashboard?expiryEntity=contract&expiryId=${file.$id}`,
				)
		: () => router.push("/contracts");

	return (
		<div className="h-full min-h-0">
			<ContractPreviewSheet
				file={file}
				backLabel={backLabel}
				onBack={onBack}
			/>
		</div>
	);
}
