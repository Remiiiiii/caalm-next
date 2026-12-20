import { Suspense } from "react";
import SsoSignInForm from "@/components/auth/SsoSignInForm";

const SsoSignInPage = () => {
	return (
		<div className="w-full max-w-[580px]">
			<Suspense fallback={null}>
				<SsoSignInForm />
			</Suspense>
		</div>
	);
};

export default SsoSignInPage;
