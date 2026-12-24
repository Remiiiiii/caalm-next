"use client";

import {
	ChevronDown,
	Clock,
	Loader2,
	Mail,
	MapPin,
	Paperclip,
	Save,
	Send,
	X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SignatureLivePreview } from "@/components/mail/SignatureLivePreview";
import { TaskAssigneeFilter } from "@/components/tasks/TaskAssigneeFilter";
import type { TaskPerson } from "@/components/tasks/task-ui";
import Avatar from "@/components/ui/avatar";
import { CaalmDatePicker } from "@/components/ui/caalm-date-picker";
import { DropdownScrollArea } from "@/components/ui/DropdownScrollArea";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { createCalendarEvent } from "@/lib/actions/calendar.client";
import {
	type ComposeQuoteKind,
	type ComposeQuoteMessage,
	type ComposeQuoteStyle,
	formatOutlookSentLabel,
	formatQuotedSendText,
	parseComposeSender,
} from "@/lib/email/compose-quote";
import type { MailboxSignatureFields } from "@/lib/email/mailbox-signature-builder";
import { combineBodyWithSignature } from "@/lib/email/signature";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type { MailFileAttachment } from "@/lib/gmail/forward-eml";
import {
	clampCalendarDescription,
	formatMeetingComposeRange,
	nextMeetingSlot,
} from "@/lib/gmail/meeting-from-mail";
import {
	MAIL_ATTACHMENTS_MAX_COUNT,
	validateMailAttachment,
} from "@/lib/mail/attachment-security";
import { cn, resolveAvatarDisplayUrl } from "@/lib/utils";

export type GmailComposeDraft = {
	to?: string;
	cc?: string;
	subject?: string;
	body?: string;
	threadId?: string;
	inReplyTo?: string;
	references?: string;
	/** Outlook Graph: reply against this message id */
	replyToMessageId?: string;
	/** When editing an existing draft, trash this id after a successful send. */
	existingDraftId?: string;
	/** Files to send with the message (e.g. forwarded .eml). */
	attachments?: MailFileAttachment[];
	/** Meeting invite compose (creates a calendar event on send). */
	kind?: "mail" | "meeting";
	meetingStartDate?: string;
	meetingStartTime?: string;
	meetingEndTime?: string;
	location?: string;
	/** Original message shown as the collapsible card under the new body. */
	quotedMessage?: ComposeQuoteMessage;
	quoteStyle?: ComposeQuoteStyle;
	quoteKind?: ComposeQuoteKind;
};

type ComposeAction = "draft" | "send" | "device";

type DirectoryUser = {
	$id: string;
	fullName?: string;
	email?: string;
	avatar?: string | null;
	department?: string;
	division?: string | null;
};

const PERSON_CHIP_CLASS =
	"inline-flex max-w-full items-center gap-1 rounded-full border border-blue/20 bg-blue/10 px-2 py-0.5 text-xs text-blue";

type LocationHit = {
	id: string;
	name: string;
	address: string;
	type?: "external" | "resource";
	resourceId?: string;
};

interface GmailComposeFormProps {
	fromEmail?: string;
	initialDraft?: GmailComposeDraft | null;
	onSent?: () => void;
	onDraftSaved?: () => void;
	/** Defaults to Gmail APIs; pass Outlook paths for Microsoft mail. */
	sendUrl?: string;
	draftsUrl?: string;
	/**
	 * Active CAALM mailbox signature HTML (managed by the mail sheet).
	 * When set, it is appended on send/draft. When missing, a setup banner shows.
	 */
	activeSignatureHtml?: string | null;
	/** Structured fields for the same live-preview design as Edit signature. */
	activeSignatureFields?: MailboxSignatureFields | null;
	signatureOrgName?: string | null;
	/** Opens the shared signature manager (Settings / Manage). */
	onOpenSignatureManage?: () => void;
	/** When set, adds “Open in device mail” to the action switch. */
	onDeviceMail?: () => void;
	/** CAALM mail pref: warn before send when the body mentions attachments but none are added. */
	attachmentWarnMissing?: boolean;
}

function bodyMentionsAttachments(text: string): boolean {
	return /\battach(ed|ment|ments)?\b/i.test(text);
}

const FIELD_INPUT =
	"h-9 w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400";

const HALF_HOUR_OPTIONS = (() => {
	const times: Array<{ value: string; label: string }> = [];
	for (let hour = 0; hour < 24; hour++) {
		for (const minute of [0, 30]) {
			const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
			const hours12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
			const ampm = hour >= 12 ? "PM" : "AM";
			times.push({
				value,
				label: `${hours12}:${String(minute).padStart(2, "0")} ${ampm}`,
			});
		}
	}
	return times;
})();

function normalizeRecipientToken(raw: string): string {
	const match = raw.match(/<([^>]+)>/);
	return (match?.[1] || raw).trim();
}

function parseRecipientEmails(list: string): string[] {
	return list
		.split(",")
		.map((part) => normalizeRecipientToken(part))
		.filter(Boolean);
}

function appendEmail(list: string, email: string): string {
	const next = normalizeRecipientToken(email);
	if (!next) return list;
	const parts = parseRecipientEmails(list);
	if (parts.some((part) => part.toLowerCase() === next.toLowerCase())) {
		return parts.join(", ");
	}
	return [...parts, next].join(", ");
}

function removeEmail(list: string, email: string): string {
	const target = email.trim().toLowerCase();
	return parseRecipientEmails(list)
		.filter((part) => part.toLowerCase() !== target)
		.join(", ");
}

function lookupDirectoryUser(
	users: DirectoryUser[],
	email: string,
): DirectoryUser | undefined {
	const key = email.trim().toLowerCase();
	return users.find((user) => user.email?.trim().toLowerCase() === key);
}

function directoryUsersToTaskPeople(users: DirectoryUser[]): TaskPerson[] {
	return users
		.filter((user) => Boolean(user.email?.trim()))
		.map((user) => {
			const email = user.email!.trim();
			const department = (user.department || "Other").trim() || "Other";
			const division = user.division?.trim() || null;
			return {
				id: user.$id,
				name: user.fullName?.trim() || email,
				email,
				department,
				division,
				subtitle: [department, division].filter(Boolean).join(" · ") || null,
				imageUrl: resolveAvatarDisplayUrl({ avatar: user.avatar }),
			};
		});
}

function PersonChip({
	email,
	user,
	onRemove,
}: {
	email: string;
	user?: DirectoryUser;
	onRemove?: () => void;
}) {
	const name = user?.fullName?.trim() || email;
	const imageUrl = resolveAvatarDisplayUrl({ avatar: user?.avatar });

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span className={PERSON_CHIP_CLASS}>
					<span className="min-w-0 whitespace-normal break-words text-left leading-snug">
						{name}
					</span>
					{onRemove ? (
						<button
							type="button"
							onClick={(e) => {
								e.stopPropagation();
								onRemove();
							}}
							className="shrink-0 cursor-pointer rounded-full p-0.5 text-blue/80 hover:bg-blue/15 hover:text-blue"
							aria-label={`Remove ${name}`}
						>
							<X className="h-3 w-3" />
						</button>
					) : null}
				</span>
			</TooltipTrigger>
			<TooltipContent
				glass
				side="top"
				className="flex max-w-xs items-center gap-2 p-2"
			>
				<Avatar
					name={name}
					userId={user?.$id || email}
					size="sm"
					imageUrl={imageUrl}
				/>
				<span className="whitespace-normal break-words text-xs">{email}</span>
			</TooltipContent>
		</Tooltip>
	);
}

function RecipientChipField({
	id,
	label,
	value,
	onChange,
	placeholder,
	users,
	showOrgPicker,
	directoryLoading,
	directoryError,
}: {
	id: string;
	label: string;
	value: string;
	onChange: (next: string) => void;
	placeholder: string;
	users: DirectoryUser[];
	showOrgPicker?: boolean;
	directoryLoading: boolean;
	directoryError: string | null;
}) {
	const [draft, setDraft] = useState("");
	const emails = parseRecipientEmails(value);

	const commitDraft = () => {
		const next = draft.trim();
		if (!next) return;
		onChange(appendEmail(value, next));
		setDraft("");
	};

	return (
		<div className="flex shrink-0 items-start gap-3 border-t border-slate-100 px-1 py-1.5 first:border-t-0">
			<label
				htmlFor={id}
				className="w-12 shrink-0 pt-1.5 text-xs font-medium text-slate-500"
			>
				{label}
			</label>
			<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
				{emails.map((email) => (
					<PersonChip
						key={email.toLowerCase()}
						email={email}
						user={lookupDirectoryUser(users, email)}
						onRemove={() => onChange(removeEmail(value, email))}
					/>
				))}
				<input
					id={id}
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onBlur={commitDraft}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === ",") {
							e.preventDefault();
							commitDraft();
						} else if (e.key === "Backspace" && !draft && emails.length > 0) {
							onChange(removeEmail(value, emails[emails.length - 1]));
						}
					}}
					placeholder={emails.length === 0 ? placeholder : ""}
					className={cn(FIELD_INPUT, "min-w-[8rem] flex-1")}
				/>
			</div>
			{showOrgPicker ? (
				<div className="pt-0.5">
					<OrgUserChevron
						users={users}
						loading={directoryLoading}
						error={directoryError}
						selectedEmails={emails}
						ariaLabel={`Add organization member to ${label.replace(":", "")}`}
						onPick={(email) => {
							const already = emails.some(
								(part) => part.toLowerCase() === email.toLowerCase(),
							);
							onChange(
								already ? removeEmail(value, email) : appendEmail(value, email),
							);
						}}
					/>
				</div>
			) : null}
		</div>
	);
}

function OrgUserChevron({
	users,
	loading,
	error,
	selectedEmails,
	onPick,
	ariaLabel,
}: {
	users: DirectoryUser[];
	loading: boolean;
	error: string | null;
	selectedEmails: string[];
	onPick: (email: string) => void;
	ariaLabel: string;
}) {
	const people = useMemo(() => directoryUsersToTaskPeople(users), [users]);
	const selectedIds = useMemo(() => {
		const selected = new Set(
			selectedEmails.map((email) => email.trim().toLowerCase()),
		);
		return people
			.filter((person) => selected.has((person.email || "").toLowerCase()))
			.map((person) => person.id)
			.join(",");
	}, [people, selectedEmails]);

	if (error) {
		return (
			<span className="inline-flex h-7 items-center px-1 text-[11px] text-red">
				People unavailable
			</span>
		);
	}

	if (loading && people.length === 0) {
		return (
			<span className="inline-flex h-7 w-7 items-center justify-center text-slate-400">
				<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
				<span className="sr-only">Loading people</span>
			</span>
		);
	}

	return (
		<TaskAssigneeFilter
			mode="pick"
			variant="icon"
			value={selectedIds}
			people={people}
			ariaLabel={ariaLabel}
			onChange={(personId) => {
				const person = people.find((row) => row.id === personId);
				const email = person?.email?.trim();
				if (email) onPick(email);
			}}
		/>
	);
}

export default function GmailComposeForm({
	fromEmail,
	initialDraft,
	onSent,
	onDraftSaved,
	sendUrl = "/api/gmail/send",
	draftsUrl = "/api/gmail/drafts",
	activeSignatureHtml = null,
	activeSignatureFields = null,
	signatureOrgName = null,
	onOpenSignatureManage,
	onDeviceMail,
	attachmentWarnMissing = true,
}: GmailComposeFormProps) {
	const { orgId } = useOrganization();
	const { toast } = useToast();
	const isMeeting = initialDraft?.kind === "meeting";
	const defaultSlot = useMemo(() => nextMeetingSlot(), []);

	const [to, setTo] = useState(initialDraft?.to || "");
	const [cc, setCc] = useState(initialDraft?.cc || "");
	const [subject, setSubject] = useState(initialDraft?.subject || "");
	const [body, setBody] = useState(initialDraft?.body || "");
	const [threadId, setThreadId] = useState(initialDraft?.threadId);
	const [inReplyTo, setInReplyTo] = useState(initialDraft?.inReplyTo);
	const [references, setReferences] = useState(initialDraft?.references);
	const [replyToMessageId, setReplyToMessageId] = useState(
		initialDraft?.replyToMessageId,
	);
	const [attachments, setAttachments] = useState<MailFileAttachment[]>(
		initialDraft?.attachments || [],
	);
	const [attaching, setAttaching] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [quotedMessage, setQuotedMessage] =
		useState<ComposeQuoteMessage | null>(initialDraft?.quotedMessage || null);
	const [quoteStyle, setQuoteStyle] = useState<ComposeQuoteStyle>(
		initialDraft?.quoteStyle || "gmail",
	);
	const [quoteKind, setQuoteKind] = useState<ComposeQuoteKind>(
		initialDraft?.quoteKind || "reply",
	);
	const [originalExpanded, setOriginalExpanded] = useState(true);
	const [meetingStartDate, setMeetingStartDate] = useState(
		initialDraft?.meetingStartDate || defaultSlot.startDate,
	);
	const [meetingStartTime, setMeetingStartTime] = useState(
		initialDraft?.meetingStartTime || defaultSlot.startTime,
	);
	const [meetingEndTime, setMeetingEndTime] = useState(
		initialDraft?.meetingEndTime || defaultSlot.endTime,
	);
	const [location, setLocation] = useState(initialDraft?.location || "");
	const [locationResults, setLocationResults] = useState<LocationHit[]>([]);
	const [locationSearching, setLocationSearching] = useState(false);
	const [timePickerOpen, setTimePickerOpen] = useState(false);
	const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
	const [directoryLoading, setDirectoryLoading] = useState(false);
	const [directoryError, setDirectoryError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	const [savingDraft, setSavingDraft] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [composeAction, setComposeAction] = useState<ComposeAction>("send");
	const [orgLogoUrl, setOrgLogoUrl] = useState<string | null>(null);
	const [orgLogoAlt, setOrgLogoAlt] = useState("Organization logo");
	const [fetchedOrgName, setFetchedOrgName] = useState<string | null>(null);

	useEffect(() => {
		if (!initialDraft) return;
		setTo(initialDraft.to || "");
		setCc(initialDraft.cc || "");
		setSubject(initialDraft.subject || "");
		setBody(initialDraft.body || "");
		setThreadId(initialDraft.threadId);
		setInReplyTo(initialDraft.inReplyTo);
		setReferences(initialDraft.references);
		setReplyToMessageId(initialDraft.replyToMessageId);
		setAttachments(initialDraft.attachments || []);
		setQuotedMessage(initialDraft.quotedMessage || null);
		setQuoteStyle(initialDraft.quoteStyle || "gmail");
		setQuoteKind(initialDraft.quoteKind || "reply");
		setOriginalExpanded(true);
		if (initialDraft.kind === "meeting") {
			const slot = nextMeetingSlot();
			setMeetingStartDate(initialDraft.meetingStartDate || slot.startDate);
			setMeetingStartTime(initialDraft.meetingStartTime || slot.startTime);
			setMeetingEndTime(initialDraft.meetingEndTime || slot.endTime);
			setLocation(initialDraft.location || "");
		}
	}, [initialDraft]);

	useEffect(() => {
		let cancelled = false;
		setDirectoryLoading(true);
		setDirectoryError(null);
		void fetch("/api/users/directory")
			.then(async (res) => {
				const data = await res.json();
				if (!res.ok) {
					throw new Error(
						typeof data?.error === "string"
							? data.error
							: "Could not load people.",
					);
				}
				if (cancelled) return;
				const rows = Array.isArray(data) ? data : [];
				setDirectoryUsers(
					rows
						.map((row: DirectoryUser) => ({
							$id: row.$id,
							fullName: row.fullName,
							email: row.email,
							avatar: row.avatar ?? null,
							department: row.department || "Other",
							division: row.division ?? null,
						}))
						.filter((row: DirectoryUser) => Boolean(row.email)),
				);
			})
			.catch((e) => {
				if (!cancelled) {
					setDirectoryError(
						toUserFacingErrorMessage(e, "Could not load people."),
					);
				}
			})
			.finally(() => {
				if (!cancelled) setDirectoryLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!isMeeting) return;
		const query = location.trim();
		if (query.length < 2) {
			setLocationResults([]);
			return;
		}
		let cancelled = false;
		const timer = window.setTimeout(() => {
			setLocationSearching(true);
			void (async () => {
				try {
					const [externalResponse, resourcesResponse] = await Promise.all([
						fetch(`/api/locations/search?q=${encodeURIComponent(query)}`),
						fetch(
							`/api/calendar/resources?search=${encodeURIComponent(query)}`,
						),
					]);
					const results: LocationHit[] = [];
					if (externalResponse.ok) {
						const externalData = await externalResponse.json();
						if (externalData.success && Array.isArray(externalData.locations)) {
							for (const loc of externalData.locations as LocationHit[]) {
								results.push({ ...loc, type: "external" });
							}
						}
					}
					if (resourcesResponse.ok) {
						const resourcesData = await resourcesResponse.json();
						if (
							resourcesData.success &&
							Array.isArray(resourcesData.resources)
						) {
							for (const resource of resourcesData.resources as Array<{
								$id: string;
								name: string;
								location?: string;
								type: string;
							}>) {
								results.push({
									id: resource.$id,
									name: `${resource.name}${
										resource.type === "room" ? " (Room)" : " (Equipment)"
									}`,
									address: resource.location || "No location specified",
									type: "resource",
									resourceId: resource.$id,
								});
							}
						}
					}
					if (!cancelled) setLocationResults(results);
				} catch {
					if (!cancelled) setLocationResults([]);
				} finally {
					if (!cancelled) setLocationSearching(false);
				}
			})();
		}, 250);
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [isMeeting, location]);

	useEffect(() => {
		let cancelled = false;
		const url = orgId
			? `/api/organization/default?orgId=${encodeURIComponent(orgId)}`
			: "/api/organization/default";
		void fetch(url)
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (cancelled || !data) return;
				const logo =
					typeof data.logoUrl === "string" && data.logoUrl.trim()
						? data.logoUrl.trim()
						: null;
				setOrgLogoUrl(logo);
				const name =
					typeof data.orgName === "string" && data.orgName.trim()
						? data.orgName.trim()
						: null;
				setFetchedOrgName(name);
				if (name) setOrgLogoAlt(`${name} logo`);
			})
			.catch(() => {
				if (!cancelled) {
					setOrgLogoUrl(null);
					setFetchedOrgName(null);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [orgId]);

	const resolvedSignatureOrgName =
		(signatureOrgName || "").trim() ||
		(fetchedOrgName || "").trim() ||
		orgLogoAlt.replace(/\s+logo$/i, "").trim();

	const canSubmit = to.trim().length > 0 && subject.trim().length > 0;
	const busy = sending || savingDraft || attaching;

	const fileToBase64 = (file: File): Promise<string> =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => {
				const result = String(reader.result || "");
				const comma = result.indexOf(",");
				resolve(comma >= 0 ? result.slice(comma + 1) : result);
			};
			reader.onerror = () => reject(reader.error || new Error("read failed"));
			reader.readAsDataURL(file);
		});

	const handleAttachFiles = async (fileList: FileList | null) => {
		if (!fileList?.length) return;
		setAttaching(true);
		setError(null);
		try {
			const next: MailFileAttachment[] = [...attachments];
			for (const file of Array.from(fileList)) {
				if (next.length >= MAIL_ATTACHMENTS_MAX_COUNT) {
					toast({
						title: "Attachment limit",
						description: `You can attach at most ${MAIL_ATTACHMENTS_MAX_COUNT} files.`,
						variant: "destructive",
					});
					break;
				}
				const bytes = new Uint8Array(await file.arrayBuffer());
				const check = validateMailAttachment({
					filename: file.name,
					mimeType: file.type,
					bytes,
				});
				if (!check.ok) {
					toast({
						title: "Attachment blocked",
						description: check.reason,
						variant: "destructive",
					});
					continue;
				}
				const contentBase64 = await fileToBase64(file);
				next.push({
					filename: check.filename,
					mimeType: check.mimeType,
					contentBase64,
				});
			}
			setAttachments(next);
		} catch (err) {
			toast({
				title: "Attachment failed",
				description: toUserFacingErrorMessage(
					err,
					"Couldn't attach that file. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setAttaching(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	const payloadBody = useMemo(() => {
		const withQuote = quotedMessage
			? `${body.trimEnd()}${formatQuotedSendText(quotedMessage, quoteStyle, quoteKind)}`
			: body;
		return combineBodyWithSignature(withQuote, activeSignatureHtml);
	}, [body, activeSignatureHtml, quotedMessage, quoteStyle, quoteKind]);

	const quotedSender = useMemo(
		() => parseComposeSender(quotedMessage?.from),
		[quotedMessage?.from],
	);
	const quotedDateLabel = useMemo(() => {
		if (!quotedMessage?.date?.trim()) return "";
		return formatOutlookSentLabel(quotedMessage.date);
	}, [quotedMessage?.date]);

	const meetingRangeLabel = formatMeetingComposeRange({
		startDate: meetingStartDate,
		startTime: meetingStartTime,
		endTime: meetingEndTime,
	});

	const handleCreateMeeting = async () => {
		setError(null);
		setSending(true);
		try {
			const participants = [to, cc]
				.map((part) => part.trim())
				.filter(Boolean)
				.join(", ");
			await createCalendarEvent({
				title: subject.trim() || "Meeting",
				startDate: meetingStartDate,
				type: "meeting",
				description: clampCalendarDescription(body),
				startTime: meetingStartTime,
				endTime: meetingEndTime,
				participants,
				location: location.trim() || undefined,
				createdBy: fromEmail || "user",
				forceCreate: true,
			});
			toast({
				title: "Meeting created",
				description: `Added to your calendar for ${meetingRangeLabel}.`,
			});
			setTo("");
			setCc("");
			setSubject("");
			setBody("");
			setLocation("");
			onSent?.();
		} catch (err) {
			setError(
				toUserFacingErrorMessage(
					err,
					"Couldn't create that meeting. Please try again.",
				),
			);
		} finally {
			setSending(false);
		}
	};

	const handleSend = async () => {
		setError(null);
		if (
			attachmentWarnMissing &&
			attachments.length === 0 &&
			bodyMentionsAttachments(body)
		) {
			const proceed = window.confirm(
				"Your message mentions an attachment, but no files are attached. Send anyway?",
			);
			if (!proceed) return;
		}
		setSending(true);
		try {
			const res = await fetch(sendUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					to,
					cc: cc.trim() || undefined,
					subject,
					body: payloadBody.body,
					contentType: payloadBody.contentType,
					threadId,
					inReplyTo,
					references,
					replyToMessageId,
					attachments: attachments.length > 0 ? attachments : undefined,
				}),
			});
			const data = await res.json();
			if (!res.ok) {
				const detail =
					typeof data.details === "string" && data.details.trim()
						? data.details.trim()
						: "";
				const hint =
					detail && !detail.startsWith("{") && detail.length < 180
						? detail
						: "";
				throw new Error(
					hint || data.error || "Couldn't send that message. Try again.",
				);
			}
			setTo("");
			setCc("");
			setSubject("");
			setBody("");
			setQuotedMessage(null);
			setThreadId(undefined);
			setInReplyTo(undefined);
			setReferences(undefined);
			setReplyToMessageId(undefined);
			setAttachments([]);
			onSent?.();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Couldn't send that message. Try again.",
			);
		} finally {
			setSending(false);
		}
	};

	const handleSaveDraft = async () => {
		setError(null);
		setSavingDraft(true);
		try {
			const res = await fetch(draftsUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					to,
					cc: cc.trim() || undefined,
					subject,
					body: payloadBody.body,
					contentType: payloadBody.contentType,
				}),
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || "Draft save failed");
			onDraftSaved?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Draft save failed");
		} finally {
			setSavingDraft(false);
		}
	};

	const runComposeAction = (next: ComposeAction) => {
		setComposeAction(next);
		if (busy) return;
		if (isMeeting) {
			if (next !== "send") return;
			if (!canSubmit) {
				setError("Add a recipient and subject before creating a meeting.");
				return;
			}
			void handleCreateMeeting();
			return;
		}
		if (next === "device") {
			onDeviceMail?.();
			return;
		}
		if (next === "draft") {
			if (!canSubmit) {
				setError("Add a recipient and subject before saving a draft.");
				return;
			}
			void handleSaveDraft();
			return;
		}
		if (!canSubmit) {
			setError("Add a recipient and subject before sending.");
			return;
		}
		void handleSend();
	};

	const actionTabs = isMeeting
		? [
				{
					value: "send" as const,
					label: sending ? "Creating…" : "Create meeting",
					icon: sending ? Loader2 : Send,
					iconClassName: sending ? "animate-spin" : undefined,
					ariaLabel: "Create meeting",
				},
			]
		: [
				{
					value: "draft" as const,
					label: savingDraft ? "Saving…" : "Save draft",
					icon: savingDraft ? Loader2 : Save,
					iconClassName: savingDraft ? "animate-spin" : undefined,
					ariaLabel: "Save draft",
				},
				{
					value: "send" as const,
					label: sending ? "Sending…" : "Send",
					icon: sending ? Loader2 : Send,
					iconClassName: sending ? "animate-spin" : undefined,
					ariaLabel: "Send email",
				},
				...(onDeviceMail
					? [
							{
								value: "device" as const,
								label: "Open mail on device",
								icon: Mail,
								ariaLabel: "Open mail on device",
							},
						]
					: []),
			];

	const fromUser = fromEmail
		? lookupDirectoryUser(directoryUsers, fromEmail)
		: undefined;

	return (
		<TooltipProvider delayDuration={200}>
			<div className="relative flex h-full min-h-0 flex-col">
				{fromEmail ? (
					<div className="flex shrink-0 items-start gap-3 px-1 py-2">
						<span className="w-12 shrink-0 pt-0.5 text-xs font-medium text-slate-500">
							From
						</span>
						<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
							<PersonChip email={fromEmail} user={fromUser} />
						</div>
					</div>
				) : null}

				<RecipientChipField
					id="gmail-compose-to"
					label="To:"
					value={to}
					onChange={setTo}
					placeholder="name@example.com"
					users={directoryUsers}
					showOrgPicker
					directoryLoading={directoryLoading}
					directoryError={directoryError}
				/>

				<RecipientChipField
					id="gmail-compose-cc"
					label="Cc"
					value={cc}
					onChange={setCc}
					placeholder="optional"
					users={directoryUsers}
					showOrgPicker
					directoryLoading={directoryLoading}
					directoryError={directoryError}
				/>

				{isMeeting ? (
					<>
						<div className="flex shrink-0 items-center gap-3 border-t border-slate-100 px-1 py-1.5">
							<span className="flex w-12 shrink-0 items-center justify-start text-slate-500">
								<Clock className="h-4 w-4" aria-hidden />
								<span className="sr-only">When</span>
							</span>
							<Popover open={timePickerOpen} onOpenChange={setTimePickerOpen}>
								<PopoverTrigger asChild>
									<button
										type="button"
										className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm text-slate-700 hover:text-navy-blue"
									>
										{meetingRangeLabel}
									</button>
								</PopoverTrigger>
								<PopoverContent
									align="start"
									className="w-80 space-y-3 border border-slate-200 bg-white p-3 shadow-lg"
								>
									<div className="space-y-1.5">
										<p className="text-xs font-medium text-slate-500">Date</p>
										<CaalmDatePicker
											value={meetingStartDate}
											disablePast
											size="sm"
											onChange={(iso) => {
												if (iso) setMeetingStartDate(iso);
											}}
										/>
									</div>
									<div className="grid grid-cols-2 gap-2">
										<div className="space-y-1.5">
											<p className="text-xs font-medium text-slate-500">
												Start
											</p>
											<Select
												value={meetingStartTime}
												onValueChange={setMeetingStartTime}
											>
												<SelectTrigger className="h-8 border-[0.25px] border-slate-300 bg-white text-xs">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{HALF_HOUR_OPTIONS.map((opt) => (
														<SelectItem key={opt.value} value={opt.value}>
															{opt.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<div className="space-y-1.5">
											<p className="text-xs font-medium text-slate-500">End</p>
											<Select
												value={meetingEndTime}
												onValueChange={setMeetingEndTime}
											>
												<SelectTrigger className="h-8 border-[0.25px] border-slate-300 bg-white text-xs">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{HALF_HOUR_OPTIONS.map((opt) => (
														<SelectItem key={opt.value} value={opt.value}>
															{opt.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
									</div>
								</PopoverContent>
							</Popover>
						</div>

						<div className="relative flex shrink-0 items-center gap-3 border-t border-slate-100 px-1 py-1.5">
							<span className="flex w-12 shrink-0 items-center justify-start text-slate-500">
								<MapPin className="h-4 w-4" aria-hidden />
								<span className="sr-only">Location</span>
							</span>
							<input
								id="gmail-compose-location"
								value={location}
								onChange={(e) => setLocation(e.target.value)}
								placeholder="Add a room or location"
								className={FIELD_INPUT}
								autoComplete="off"
							/>
							{location.trim().length >= 2 &&
							(locationSearching || locationResults.length > 0) ? (
								<div className="absolute left-12 right-1 top-full z-20 mt-1 max-h-40 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-md">
									<DropdownScrollArea className="max-h-40">
										{locationSearching ? (
											<p className="px-3 py-2 text-xs text-slate-500">
												Searching locations…
											</p>
										) : (
											locationResults.map((hit) => (
												<button
													key={hit.id}
													type="button"
													className="flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-left hover:bg-[#F2F5F9]"
													onClick={() => {
														setLocation(hit.address || hit.name);
														setLocationResults([]);
													}}
												>
													<MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
													<span className="min-w-0">
														<span className="block truncate text-sm text-slate-700">
															{hit.name}
														</span>
														<span className="block truncate text-[11px] text-slate-500">
															{hit.address}
														</span>
													</span>
												</button>
											))
										)}
									</DropdownScrollArea>
								</div>
							) : null}
						</div>
					</>
				) : null}

				<div className="flex shrink-0 items-center gap-3 border-t border-slate-100 px-1 py-1.5">
					<label
						htmlFor="gmail-compose-subject"
						className="w-12 shrink-0 text-xs font-medium text-slate-500"
					>
						Subject
					</label>
					<input
						id="gmail-compose-subject"
						value={subject}
						onChange={(e) => setSubject(e.target.value)}
						placeholder="What’s this about?"
						className={FIELD_INPUT}
					/>
				</div>

				{!isMeeting ? (
					<div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-100 px-1 py-2">
						<span className="w-12 shrink-0 text-xs font-medium text-slate-500">
							Files
						</span>
						<input
							ref={fileInputRef}
							type="file"
							multiple
							className="sr-only"
							aria-hidden
							tabIndex={-1}
							onChange={(e) => void handleAttachFiles(e.target.files)}
						/>
						<button
							type="button"
							disabled={busy}
							className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
							onClick={() => fileInputRef.current?.click()}
						>
							{attaching ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Paperclip className="h-3.5 w-3.5 text-slate-500" />
							)}
							{attaching ? "Attaching…" : "Attach"}
						</button>
						{attachments.map((file) => (
							<span
								key={`${file.filename}-${file.contentBase64.slice(0, 12)}`}
								className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
							>
								<Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-500" />
								<span className="truncate">{file.filename}</span>
								<button
									type="button"
									className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
									aria-label={`Remove ${file.filename}`}
									onClick={() =>
										setAttachments((prev) =>
											prev.filter((item) => item.filename !== file.filename),
										)
									}
								>
									<X className="h-3.5 w-3.5" />
								</button>
							</span>
						))}
					</div>
				) : null}

				{/* New message + signature + optional original-message card (spec: below Subject). */}
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-slate-100">
					{/* No flex-1 here: a capped height lets the signature paint over the quote card. */}
					<div className="flex flex-col px-[18px] pt-4 pb-3">
						<textarea
							id="gmail-compose-body"
							value={body}
							onChange={(e) => setBody(e.target.value)}
							placeholder={isMeeting ? "Meeting notes…" : "Write your message…"}
							className={cn(
								"min-h-[7rem] w-full resize-none bg-transparent p-0 outline-none",
								"font-[family-name:ui-sans-serif,Segoe_UI,Helvetica_Neue,Arial,sans-serif]",
								"text-[13px] font-normal leading-[1.55] text-slate-700",
								"placeholder:text-slate-400",
							)}
						/>

						{!isMeeting && activeSignatureFields?.name?.trim() ? (
							<div className="shrink-0 pt-3">
								<SignatureLivePreview
									fields={activeSignatureFields}
									orgLogoUrl={orgLogoUrl}
									orgName={resolvedSignatureOrgName}
								/>
							</div>
						) : !isMeeting && onOpenSignatureManage ? (
							<div className="shrink-0 pt-3">
								<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
									<p className="text-xs font-medium text-slate-700">
										Email signature
									</p>
									<button
										type="button"
										className="shrink-0 text-xs font-medium text-navy hover:underline"
										onClick={onOpenSignatureManage}
									>
										Manage
									</button>
								</div>
							</div>
						) : null}
					</div>

					{quotedMessage && !isMeeting ? (
						<div className="shrink-0 px-[18px] pb-4">
							<button
								type="button"
								onClick={() => setOriginalExpanded((open) => !open)}
								className="group mt-[18px] flex w-full cursor-pointer items-center gap-[5px] border-t border-slate-200 pt-[14px] text-left"
								aria-expanded={originalExpanded}
							>
								<span className="text-[12px] font-semibold text-slate-500 transition-colors group-hover:text-slate-700">
									Original message
								</span>
								<ChevronDown
									className={cn(
										"h-2.5 w-2.5 text-slate-500 transition-transform duration-200 group-hover:text-slate-700",
										originalExpanded && "rotate-180",
									)}
									aria-hidden
								/>
							</button>

							{originalExpanded ? (
								<div className="mt-[14px] overflow-hidden rounded-[10px] border border-slate-300 bg-white">
									<div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
										<span
											className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-navy-blue text-[8px] font-semibold text-white"
											aria-hidden
										>
											{quotedSender.name
												.split(/\s+/)
												.filter(Boolean)
												.slice(0, 2)
												.map((part) => part[0]?.toUpperCase() || "")
												.join("") || "?"}
										</span>
										<div className="min-w-0 flex-1 leading-none">
											<span className="whitespace-normal break-words text-[12px] font-semibold leading-none text-slate-700">
												{quotedSender.name}
											</span>
											{quotedSender.email ? (
												<span className="ml-1.5 whitespace-normal break-words text-[11px] font-normal leading-none text-slate-400">
													{quotedSender.email}
												</span>
											) : null}
										</div>
										{quotedDateLabel ? (
											<span className="shrink-0 whitespace-normal break-words text-right text-[10.5px] leading-none text-slate-400">
												{quotedDateLabel}
											</span>
										) : null}
									</div>
									<div className="whitespace-pre-wrap px-4 py-3.5 text-[12px] leading-[1.6] text-slate-500">
										{(quotedMessage.bodyText || "").trim() || "(Empty message)"}
									</div>
								</div>
							) : null}
						</div>
					) : null}
				</div>

				{error ? (
					<p className="mt-2 text-sm text-red" role="alert">
						{error}
					</p>
				) : null}

				<div className="flex shrink-0 items-center justify-center border-t border-slate-200/80 px-1 pt-3">
					<SegmentedToggle
						value={composeAction}
						onChange={runComposeAction}
						ariaLabel={isMeeting ? "Meeting actions" : "Compose actions"}
						tabs={actionTabs}
						className={cn("-mx-4")}
					/>
				</div>
			</div>
		</TooltipProvider>
	);
}
