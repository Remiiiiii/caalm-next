import { useCallback, useState } from "react";
import useSWR from "swr";
import { useToast } from "@/hooks/use-toast";
import { refreshDashboardInvitations } from "@/lib/ui/refreshDashboardInvitations";
import { resolveInviteDepartment } from "../../constants";

export interface UninvitedUser {
	$id: string;
	email: string;
	fullName: string;
	$createdAt: string;
	jobTitle?: string | null;
}

export interface InviteFormState {
	selectedUserId: string;
	role: string;
	jobTitle: string;
	department: string;
	division: string;
}

const EMPTY_INVITE_FORM: InviteFormState = {
	selectedUserId: "",
	role: "",
	jobTitle: "",
	department: "",
	division: "",
};

const uninvitedFetcher = async (url: string) => {
	const res = await fetch(url, { credentials: "include" });
	if (!res.ok) throw new Error("Failed to fetch uninvited users");
	return res.json() as Promise<{ data?: UninvitedUser[]; success?: boolean }>;
};

const fetchUninvitedUsers = (refresh = false) =>
	uninvitedFetcher(
		refresh ? "/api/users/uninvited?refresh=1" : "/api/users/uninvited",
	);

interface UseOrgInviteManagementParams {
	orgId: string;
	/** Attributed as the inviter on the created invitation (e.g. "Admin", "Executive"). */
	invitedByLabel: string;
	userId: string | null;
	/** Delay the uninvited-users fetch until the main dashboard data has settled. */
	unifiedLoading: boolean;
	prependInvitation: (invitation: unknown) => Promise<void>;
	removeInvitation: (token: string) => Promise<void>;
	refreshUnified: (
		data?: any,
		options?: Record<string, unknown>,
	) => Promise<unknown>;
}

/**
 * Invite-a-user form state, uninvited-users list, and the invitation
 * create/resend/revoke/delete handlers — identical across every org-level
 * dashboard tier, so it lives in one place instead of being copy-pasted.
 */
export function useOrgInviteManagement({
	orgId,
	invitedByLabel,
	userId,
	unifiedLoading,
	prependInvitation,
	removeInvitation,
	refreshUnified,
}: UseOrgInviteManagementParams) {
	const { toast } = useToast();

	const { data: uninvitedRes, mutate: refreshUninvited } = useSWR(
		!unifiedLoading && userId ? "/api/users/uninvited" : null,
		uninvitedFetcher,
		{
			revalidateOnFocus: false,
			dedupingInterval: 120000,
		},
	);
	const uninvitedUsers = uninvitedRes?.data ?? [];

	const [inviteForm, setInviteForm] = useState<InviteFormState>({
		...EMPTY_INVITE_FORM,
	});
	const [loadingInvite, setLoadingInvite] = useState(false);
	const [refreshLoading, setRefreshLoading] = useState(false);
	const [addingInvitations, setAddingInvitations] = useState<Set<string>>(
		new Set(),
	);

	const createInvitation = useCallback(
		async (invitationData: Record<string, unknown>) => {
			const response = await fetch("/api/invitations", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "include",
				body: JSON.stringify(invitationData),
			});
			const responseData = await response.json().catch(() => ({}));
			if (!response.ok) {
				const message =
					(typeof responseData.details === "string" && responseData.details) ||
					(typeof responseData.error === "string" && responseData.error) ||
					"Failed to create invitation";
				throw new Error(message);
			}
			const created = responseData.data;

			if (created?.token) {
				await prependInvitation({
					$id: created.$id ?? `temp-${created.token}`,
					name: String(invitationData.name ?? created.name ?? ""),
					email: String(invitationData.email ?? created.email ?? ""),
					role: String(invitationData.role ?? created.role ?? ""),
					token: created.token,
					expiresAt: created.expiresAt,
					status: created.status ?? "pending-review",
					revoked: false,
					$createdAt: created.$createdAt ?? new Date().toISOString(),
					department:
						typeof invitationData.department === "string"
							? invitationData.department
							: typeof created.department === "string"
								? created.department
								: undefined,
					division:
						typeof invitationData.division === "string"
							? invitationData.division
							: typeof created.division === "string"
								? created.division
								: undefined,
					invitedBy:
						typeof invitationData.invitedBy === "string"
							? invitationData.invitedBy
							: typeof created.invitedBy === "string"
								? created.invitedBy
								: undefined,
				});
			}

			await refreshUnified(undefined, { revalidate: true });
			await refreshUninvited(fetchUninvitedUsers(true), { revalidate: false });
			return created;
		},
		[prependInvitation, refreshUnified, refreshUninvited],
	);

	const revokeInvitation = useCallback(
		async (token: string) => {
			await removeInvitation(token);
			try {
				const response = await fetch(`/api/invitations/${token}/revoke`, {
					method: "PUT",
				});
				if (!response.ok) throw new Error("Failed to revoke invitation");
				await refreshDashboardInvitations();
				await refreshUninvited(fetchUninvitedUsers(true), {
					revalidate: false,
				});
				// Keep the row gone even if a stale server cache briefly returns it.
				await removeInvitation(token);
			} catch (error) {
				await refreshUnified(undefined, { revalidate: true });
				throw error;
			}
		},
		[removeInvitation, refreshUninvited, refreshUnified],
	);

	const deleteInvitation = useCallback(async (token: string) => {
		const response = await fetch(`/api/invitations/${token}/delete`, {
			method: "DELETE",
		});
		if (!response.ok) throw new Error("Failed to delete invitation");
	}, []);

	const handleRefreshUsers = useCallback(async () => {
		setRefreshLoading(true);
		try {
			await Promise.all([
				refreshUnified(),
				refreshUninvited(fetchUninvitedUsers(true), { revalidate: false }),
			]);
			toast({
				title: "Success",
				description: "User list refreshed successfully",
			});
		} catch {
			toast({
				title: "Error",
				description: "Failed to refresh user list",
				variant: "destructive",
			});
		} finally {
			setRefreshLoading(false);
		}
	}, [refreshUnified, refreshUninvited, toast]);

	const handleInviteSubmit = useCallback(
		async (e: React.FormEvent) => {
			e.preventDefault();
			if (!inviteForm.selectedUserId) {
				toast({
					title: "Error",
					description: "Please select a user to invite",
					variant: "destructive",
				});
				return;
			}
			if (!inviteForm.role) {
				toast({
					title: "Error",
					description: "Please select a role",
					variant: "destructive",
				});
				return;
			}
			const inviteDepartment = resolveInviteDepartment(
				inviteForm.department,
				inviteForm.division,
			);
			if (!inviteDepartment) {
				toast({
					title: "Error",
					description: "Select a department before sending the invite.",
					variant: "destructive",
				});
				return;
			}

			setLoadingInvite(true);
			const selectedUser = uninvitedUsers.find(
				(u) => u.$id === inviteForm.selectedUserId,
			);
			if (!selectedUser) {
				toast({
					title: "Error",
					description: "Selected user not found",
					variant: "destructive",
				});
				setLoadingInvite(false);
				return;
			}

			try {
				const tempToken = `temp_token_${Date.now()}`;
				setAddingInvitations((prev) => new Set(prev).add(tempToken));
				const created = await createInvitation({
					email: selectedUser.email,
					name: selectedUser.fullName,
					role: inviteForm.role,
					jobTitle: inviteForm.jobTitle.trim() || undefined,
					department: inviteDepartment,
					division: inviteForm.division,
					orgId,
					invitedBy: invitedByLabel,
				});

				if (created?.token) {
					setAddingInvitations((prev) => {
						const next = new Set(prev);
						next.delete(tempToken);
						next.add(created.token);
						return next;
					});
				}
				toast({
					title: "Invitation Sent",
					description: `Invitation sent to ${selectedUser.fullName} (${selectedUser.email})`,
				});
				setInviteForm({ ...EMPTY_INVITE_FORM });
				setTimeout(() => {
					setAddingInvitations((prev) => {
						const newSet = new Set(prev);
						newSet.delete(tempToken);
						if (created?.token) newSet.delete(created.token);
						return newSet;
					});
				}, 300);
			} catch (error) {
				toast({
					title: "Error",
					description:
						error instanceof Error
							? error.message
							: "Failed to send invitation. Please try again.",
					variant: "destructive",
				});
			} finally {
				setLoadingInvite(false);
			}
		},
		[
			createInvitation,
			inviteForm,
			invitedByLabel,
			orgId,
			toast,
			uninvitedUsers,
		],
	);

	const executeResendInvitation = useCallback(async (token: string) => {
		const response = await fetch(`/api/invitations/${token}/resend`, {
			method: "POST",
		});
		if (!response.ok) {
			const errorData = await response.json().catch(() => ({}));
			throw new Error(
				(typeof errorData.error === "string" && errorData.error) ||
					"Failed to resend invitation",
			);
		}
	}, []);

	const executeDeleteInvitation = useCallback(
		async (token: string) => {
			await removeInvitation(token);
			try {
				await deleteInvitation(token);
				await refreshUnified(undefined, { revalidate: true });
				await removeInvitation(token);
			} catch (error) {
				await refreshUnified(undefined, { revalidate: true });
				throw error;
			}
		},
		[removeInvitation, deleteInvitation, refreshUnified],
	);

	return {
		uninvitedUsers,
		inviteForm,
		setInviteForm,
		loadingInvite,
		refreshLoading,
		addingInvitations,
		handleRefreshUsers,
		handleInviteSubmit,
		revokeInvitation,
		executeResendInvitation,
		executeDeleteInvitation,
	};
}
