import { Suspense } from "react";
import SsoStepUpConfirmed from "@/components/auth/SsoStepUpConfirmed";

/** The company sign-in popup lands here after confirming a sensitive action. */
const SsoStepUpConfirmedPage = () => {
	return (
		<div className="w-full max-w-[580px]">
			<Suspense fallback={null}>
				<SsoStepUpConfirmed />
			</Suspense>
		</div>
	);
};

export default SsoStepUpConfirmedPage;
