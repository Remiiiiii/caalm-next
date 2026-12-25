"use client";

// import { Separator } from '@/components/ui/separator';
import {
	Bot,
	Building,
	ChevronDown as ChevronDownIcon,
	ChevronRight,
	Download,
	File,
	FileArchive,
	FileImage,
	FileSpreadsheet,
	FileText,
	Lightbulb,
	Loader2,
	Mail,
	MapPin,
	Phone,
	RefreshCw,
	Shield,
	Sparkles,
	Star,
	User,
	X,
	type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import {
	// useMemo,
	useCallback,
	useEffect,
	useState,
} from "react";
import useSWR from "swr";
// import { Input } from '@/components/ui/input';
import AssistantAvatar from "@/components/assistant/AssistantAvatar";
import { ContractAnalysisCards } from "@/components/contract-assistant/ContractAnalysisCards";
import type { ContractChatMessage } from "@/components/contract-assistant/ContractAssistantChat";
import {
	AskCaalmComposer,
	ContractAssistantChat,
} from "@/components/contract-assistant/ContractAssistantChat";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import type { ContractStarterPrompt } from "@/lib/ai/contract-assistant.types";
import { splitProseParagraphs } from "@/lib/ai/split-prose";
import type { ContractAnalysis } from "@/lib/ai-contract-analyzer";
import type { SAMContract } from "@/lib/sam-config";
import { cn } from "@/lib/utils";

interface ContractDocumentViewerProps {
	isOpen: boolean;
	onClose: () => void;
	contract: SAMContract | null;
	contractContent?: string;
}

function FactRow({
	icon: Icon,
	label,
	children,
}: {
	icon: LucideIcon;
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="grid grid-cols-[1rem_1fr] items-start gap-x-2">
			<Icon size={16} className="mt-0.5 shrink-0 text-cyan-600" />
			<div>
				<span className="text-sm font-medium text-slate-700">{label}</span>
				<div className="mt-0.5">{children}</div>
			</div>
		</div>
	);
}

function DueDateBadge({ dueDate }: { dueDate?: string | null }) {
	const pill =
		"inline-block px-2 py-0.5 text-xs rounded-full border whitespace-nowrap";
	if (!dueDate) {
		return (
			<span className={`${pill} bg-slate-100 text-slate-600 border-slate-200`}>
				N/A
			</span>
		);
	}
	const diffInDays = Math.floor(
		(new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
	);
	let tone = "bg-green/10 text-green border-green/20";
	let text = "Upcoming";
	if (diffInDays < 0) {
		tone = "bg-red/10 text-red border-red/20";
		text = "Overdue";
	} else if (diffInDays <= 1) {
		tone = "bg-red/10 text-red border-red/20";
		text = "Due today";
	} else if (diffInDays <= 3) {
		tone = "bg-orange/10 text-orange border-orange/20";
		text = "Due soon";
	} else if (diffInDays <= 7) {
		tone = "bg-blue/10 text-blue border-blue/20";
		text = "Due this week";
	}
	return <span className={`${pill} ${tone}`}>{text}</span>;
}

// Using the ContractAnalysis interface from the AI analyzer
type AIAnalysis = ContractAnalysis;

const ContractDocumentViewer: React.FC<ContractDocumentViewerProps> = ({
	isOpen,
	onClose,
	contract,
	contractContent,
}) => {
	const router = useRouter();
	const { orgId } = useOrganization();
	const { permissions } = usePermissions();
	const { toast } = useToast();
	const canCreateProposal = permissions.includes(PERMISSIONS.PROPOSALS.CREATE);
	const [isCreatingProposal, setIsCreatingProposal] = useState(false);
	// Document state
	const [content, setContent] = useState<string>("");
	// const [zoom, setZoom] = useState<number>(100);
	// const [searchTerm, setSearchTerm] = useState<string>('');
	// const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
	// const [currentSearchIndex, setCurrentSearchIndex] = useState<number>(-1);

	// AI Analysis state
	const [aiAnalysis, setAiAnalysis] = useState<AIAnalysis | null>(null);
	const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
	const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
	const [starterPrompts, setStarterPrompts] = useState<ContractStarterPrompt[]>(
		[],
	);
	const [suggestedQuestions, setSuggestedQuestions] = useState<string[]>([]);
	const [contractMessages, setContractMessages] = useState<
		ContractChatMessage[]
	>([]);

	// UI state
	const [showAiPanel, setShowAiPanel] = useState<boolean>(false);
	const [showSmartSummary, setShowSmartSummary] = useState<boolean>(true);
	const [showMainDescription, setShowMainDescription] =
		useState<boolean>(false);
	const [showContractFacts, setShowContractFacts] = useState<boolean>(true);
	const [activeTab, setActiveTab] = useState<"analysis" | "ask">("analysis");
	const [analysisTime, setAnalysisTime] = useState<string | null>(null);

	// SWR fetcher function
	const fetcher = useCallback(async (url: string) => {
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(`HTTP ${response.status}: ${response.statusText}`);
		}
		return response.json();
	}, []);

	// SWR hook for contract details
	const { data: swrData, error: swrError } = useSWR(
		contract
			? `/api/sam/contract-details?noticeId=${encodeURIComponent(
					contract.noticeId,
				)}`
			: null,
		fetcher,
		{
			revalidateOnFocus: false,
			revalidateOnReconnect: false,
			dedupingInterval: 60000, // 1 minute
			errorRetryCount: 2,
			onError: (error) => {
				console.error("SWR error fetching contract details:", error);
			},
			onSuccess: (data) => {
				if (data.success && data.data) {
					console.log("Contract details fetched successfully:", {
						source: data.source,
						hasDescription: !!data.data.description,
						resourceLinksCount: data.data.resourceLinks?.length || 0,
						attachmentsCount: data.data.attachments?.length || 0,
					});
				}
			},
		},
	);

	// Extract contract details from SWR response
	const contractDetails = swrData?.success ? swrData.data : null;

	// Handle SWR errors
	useEffect(() => {
		if (swrError) {
			console.error("SWR error:", swrError.message);
		}
	}, [swrError]);

	// Generate document content from contract object
	const generateDocumentContent = useCallback(
		(contract: SAMContract): string => {
			const description =
				contractDetails?.description ||
				contract.description ||
				"No description available.";
			const resourceLinks =
				contractDetails?.resourceLinks || contract.resourceLinks || [];

			return `
GOVERNMENT CONTRACT OPPORTUNITY

Document ID: ${contract.noticeId}
Title: ${contract.title}

BASIC INFORMATION
=================

Solicitation Number: ${contract.solicitationNumber || "N/A"}
Type: ${contract.type || "N/A"}
Set-Aside Type: ${contract.typeOfSetAsideDescription || "N/A"}
Competition Type: ${contract.fullParentPathName || "N/A"}

IMPORTANT DATES
===============

Posted Date: ${
				contract.postedDate
					? new Date(contract.postedDate).toLocaleDateString()
					: "N/A"
			}
Response Due Date: ${
				contract.responseDeadLine
					? new Date(contract.responseDeadLine).toLocaleDateString()
					: "N/A"
			}
Archive Date: ${
				contract.archiveDate
					? new Date(contract.archiveDate).toLocaleDateString()
					: "N/A"
			}

LOCATION INFORMATION
===================

Office: ${contract.officeAddress?.city || "N/A"}, ${
				contract.officeAddress?.state || "N/A"
			} ${contract.officeAddress?.zipcode || ""}
Point of Contact: ${contract.pointOfContact?.[0]?.fullName || "N/A"}
Email: ${contract.pointOfContact?.[0]?.email || "N/A"}
Phone: ${contract.pointOfContact?.[0]?.phone || "N/A"}

DESCRIPTION
===========

${description}

ADDITIONAL INFORMATION
=====================

NAICS Code: ${contract.naicsCode || "N/A"}
Classification Code: ${contract.classificationCode || "N/A"}
Active Status: ${contract.active ? "Active" : "Inactive"}

RESOURCE LINKS
==============

${
	resourceLinks.length > 0
		? resourceLinks
				.map(
					(link: { title?: string; url?: string; href?: string }) =>
						`${link.title || "Link"}: ${"url" in link ? link.url : link.href}`,
				)
				.join("\n")
		: "No resource links available."
}

${
	contractDetails?.attachments && contractDetails.attachments.length > 0
		? `
ATTACHMENTS
===========

${contractDetails.attachments
	.map(
		(attachment: { title: string; url: string }) =>
			`${attachment.title}: ${attachment.url}`,
	)
	.join("\n")}
`
		: ""
}
    `;
		},
		[contractDetails],
	);

	// Generate document content from contract data
	useEffect(() => {
		if (contract) {
			const documentContent = generateDocumentContent(contract);
			setContent(contractContent || documentContent);
		}
	}, [contract, contractContent, generateDocumentContent]);

	const handleGenerateProposal = useCallback(async () => {
		if (!contract || !canCreateProposal) return;
		setIsCreatingProposal(true);
		try {
			const res = await fetch("/api/proposals", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					...(orgId ? { "x-org-id": orgId } : {}),
				},
				body: JSON.stringify({
					title: contract.title,
					solicitationRef: contract.noticeId,
					corpus: content || undefined,
					linkedContractId: contract.noticeId,
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				proposal?: { $id: string };
				error?: string;
			};
			if (!res.ok || !data.proposal) {
				throw new Error(data.error || "Could not create proposal");
			}
			onClose();
			router.push(`/contracts/proposals/${data.proposal.$id}`);
		} catch (error) {
			toast({
				title: "Could not start proposal",
				description: error instanceof Error ? error.message : undefined,
				variant: "destructive",
			});
		} finally {
			setIsCreatingProposal(false);
		}
	}, [canCreateProposal, content, contract, onClose, orgId, router, toast]);

	// Helper function to get time ago
	const getTimeAgo = (dateString: string) => {
		const date = new Date(dateString);
		const now = new Date();
		const diffInMs = now.getTime() - date.getTime();
		const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

		if (diffInDays === 0) return "Today";
		if (diffInDays === 1) return "1 day ago";
		if (diffInDays > 1) return `${diffInDays} days ago`;
		if (diffInDays < 0) return `in ${Math.abs(diffInDays)} days`;
		return "Unknown";
	};

	// Helper function to get file icon
	const getFileIcon = (fileName: string) => {
		const extension = fileName.split(".").pop()?.toLowerCase();
		switch (extension) {
			case "pdf":
				return <FileText className="h-5 w-5 text-red" />;
			case "doc":
			case "docx":
				return <FileText className="h-5 w-5 text-blue-500" />;
			case "xls":
			case "xlsx":
				return <FileSpreadsheet className="h-5 w-5 text-green-500" />;
			case "jpg":
			case "jpeg":
			case "png":
			case "gif":
				return <FileImage className="h-5 w-5 text-purple-500" />;
			case "zip":
			case "rar":
				return <FileArchive className="h-5 w-5 text-orange-500" />;
			default:
				return <File className="h-5 w-5 text-gray-500" />;
		}
	};

	const formatDescription = (description: string): string[] => {
		if (!description) return ["No description available."];

		const stripHtml = (html: string): string => {
			const tmp = document.createElement("div");
			tmp.innerHTML = html;
			return tmp.textContent || tmp.innerText || "";
		};

		return splitProseParagraphs(stripHtml(description));
	};

	// AI Analysis functions
	const performAIAnalysis = async () => {
		if (!content) return;

		setActiveTab("analysis");
		setIsAnalyzing(true);
		try {
			console.log("Starting AI contract analysis...");

			const enhancedContent = contractDetails?.description
				? `${content}\n\nENHANCED DESCRIPTION FROM SAM.GOV:\n${contractDetails.description}`
				: content;

			const response = await fetch("/api/contract-analysis", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					content: enhancedContent,
					contractTitle: contract?.title,
					contractType: contract?.type,
					analysisType: "comprehensive",
				}),
			});

			if (!response.ok) {
				throw new Error(
					`AI analysis failed: ${response.status} ${response.statusText}`,
				);
			}

			const result = await response.json();

			if (!result.success) {
				throw new Error(result.error || "AI analysis failed");
			}

			console.log("AI analysis completed:", {
				keyTermsCount: result.analysis.keyTerms.length,
				confidence: result.analysis.confidence,
				fallback: result.fallback || false,
			});

			setAiAnalysis(result.analysis);
			setAnalysisTime(
				new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
			);
			setStarterPrompts(result.starterPrompts || []);
			setSuggestedQuestions(result.suggestedQuestions || []);
			if (result.analysis?.summary) {
				setContractMessages([
					{
						id: "summary",
						role: "assistant",
						text: result.analysis.summary,
					},
				]);
			}

			if (result.fallback) {
				console.warn(
					"Using fallback analysis - AI service may not be configured",
				);
			}
		} catch (error) {
			console.error("Error performing AI analysis:", error);
			const fallbackAnalysis: AIAnalysis = {
				keyTerms: [],
				importantDates: [
					{
						label: "Posted Date",
						date: contract?.postedDate || "Not specified",
					},
					{
						label: "Response Deadline",
						date: contract?.responseDeadLine || "Not specified",
					},
				].filter((item) => item.date !== "Not specified"),
				financialInfo: [
					...(contract?.type
						? [{ label: "Contract Type", value: contract.type }]
						: []),
					...(contract?.typeOfSetAsideDescription
						? [
								{
									label: "Set-Aside",
									value: contract.typeOfSetAsideDescription,
								},
							]
						: []),
				],
				parties: contract?.fullParentPathName
					? [{ name: contract.fullParentPathName, role: "Contracting Agency" }]
					: [],
				risks: [],
				opportunities: [],
				recommendations: [],
				complianceRequirements: [],
				performanceMetrics: [],
				summary:
					"AI analysis is unavailable right now. Showing only fields already on this solicitation record.",
				confidence: 0,
			};

			setAiAnalysis(fallbackAnalysis);
			setAnalysisTime(
				new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
			);
		} finally {
			setIsAnalyzing(false);
		}
	};

	const sendContractMessage = async (question: string) => {
		if (!question.trim() || !content) return;

		const userMessage: ContractChatMessage = {
			id: `${Date.now()}`,
			role: "user",
			text: question.trim(),
		};
		setContractMessages((prev) => [...prev, userMessage]);
		setIsAiLoading(true);
		try {
			const enhancedContent = contractDetails?.description
				? `${content}\n\nENHANCED DESCRIPTION FROM SAM.GOV:\n${contractDetails.description}`
				: content;

			const previousContext = [...contractMessages, userMessage]
				.slice(-4)
				.map((message) => `${message.role}: ${message.text}`)
				.join("\n");

			const response = await fetch("/api/ai-analyze", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					action: "question",
					context: "contract",
					question: question.trim(),
					fileName: contract?.title || "Contract Document",
					fileType: "contract",
					fileContent: enhancedContent,
					previousContext,
				}),
			});

			if (!response.ok) {
				throw new Error(
					`AI chat failed: ${response.status} ${response.statusText}`,
				);
			}

			const result = await response.json();
			setSuggestedQuestions(result.suggestedQuestions || []);
			setContractMessages((prev) => [
				...prev,
				{
					id: `${Date.now()}-ai`,
					role: "assistant",
					text:
						result.answerMarkdown ||
						result.answer ||
						"I could not answer that.",
					citations: result.citations || [],
				},
			]);
		} catch (error) {
			console.error("Error getting AI response:", error);
			setContractMessages((prev) => [
				...prev,
				{
					id: `${Date.now()}-error`,
					role: "assistant",
					text: "Sorry, I encountered an error while analyzing your question. Please try again.",
				},
			]);
		} finally {
			setIsAiLoading(false);
		}
	};

	const handleSendMessage = (question: string) => {
		setActiveTab("ask");
		void sendContractMessage(question);
	};

	if (!contract) return null;

	return (
		<Dialog open={isOpen} onOpenChange={onClose}>
			{/* Fixed viewport height; body uses push-slide for AI panel */}
			<DialogContent className="flex h-[95vh] max-h-[95vh] w-[96vw] max-w-384 flex-col gap-0 overflow-hidden rounded-[26px] p-0 shadow-drop-1 sm:max-w-384">
				{/* Top bar stays full-width — Save / AI Analysis never shift */}
				<div className="flex shrink-0 items-center justify-end gap-2 border-b border-slate-200 px-6 py-4">
					<DialogTitle className="sr-only">{contract.title}</DialogTitle>
					<DialogDescription className="sr-only">
						Contract document preview.
					</DialogDescription>
					<Button size="sm" className="primary-btn">
						<Star className="h-4 w-4" />
						Save
					</Button>
					<Button
						size="sm"
						disabled={isAnalyzing}
						onClick={() => {
							setShowAiPanel(true);
							setShowMainDescription(true);
							setShowContractFacts(false);
							void performAIAnalysis();
						}}
						className="shadow-drop-1 primary-btn"
					>
						{isAnalyzing ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<Sparkles className="h-4 w-4" />
						)}
						AI Analysis
					</Button>
				</div>

				{/* Push layout: left content narrows; AI panel slides in from the right */}
				<div className="flex min-h-0 flex-1 overflow-hidden">
					{/* Left document column — shifts left when panel opens */}
					<div className="min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
						<div>
							<h2 className="text-xl font-bold sidebar-gradient-text">
								{contract.title}
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								ID: {contract.noticeId}
							</p>
						</div>

						{/* Smart Summary Section */}
						<Card className="rounded-xl border border-light-300 bg-white/80 shadow-drop-1 backdrop-blur">
							<CardHeader
								className="cursor-pointer pb-3"
								onClick={() => setShowSmartSummary(!showSmartSummary)}
							>
								<div className="flex items-center justify-between">
									<CardTitle className="flex items-center gap-2 text-lg font-semibold sidebar-gradient-text">
										<Lightbulb className="h-5 w-5 text-navy-blue" />
										Smart Summary
									</CardTitle>
									{showSmartSummary ? (
										<ChevronDownIcon className="h-4 w-4 text-slate-500" />
									) : (
										<ChevronRight className="h-4 w-4 text-slate-500" />
									)}
								</div>
							</CardHeader>
							{showSmartSummary && (
								<CardContent>
									<p className="text-sm leading-relaxed text-slate-700">
										{aiAnalysis?.summary ||
											`The ${
												contract.fullParentPathName || "Department"
											} is seeking bids for ${
												contract.type?.toLowerCase() || "services"
											} for its ${
												contract.officeAddress?.city || "facilities"
											}. This contract opportunity involves ${
												contract.typeOfSetAsideDescription
													? `a ${contract.typeOfSetAsideDescription.toLowerCase()}`
													: "competitive bidding"
											}. The contract will be performed at ${
												contract.officeAddress?.city || "specified location"
											}, ${
												contract.officeAddress?.state || ""
											} and requires compliance with all applicable federal regulations and requirements.`}
									</p>
								</CardContent>
							)}
						</Card>

						{/* Full Description */}
						<Card className="rounded-xl border border-light-300 bg-white/80 shadow-drop-1 backdrop-blur">
							<CardHeader
								className="cursor-pointer pb-3"
								onClick={() => setShowMainDescription(!showMainDescription)}
							>
								<div className="flex items-center justify-between">
									<CardTitle className="flex items-center gap-2 text-lg font-semibold sidebar-gradient-text">
										<FileText className="h-5 w-5 text-navy-blue" />
										Full Description
									</CardTitle>
									{showMainDescription ? (
										<ChevronDownIcon className="h-4 w-4 text-slate-500" />
									) : (
										<ChevronRight className="h-4 w-4 text-slate-500" />
									)}
								</div>
							</CardHeader>
							{showMainDescription && (
								<CardContent>
									<div className="space-y-3 text-sm leading-relaxed text-slate-700">
										{formatDescription(
											contractDetails?.description ||
												contract.description ||
												"No description available.",
										).map((paragraph, index) => (
											<p key={`${index}-${paragraph.slice(0, 24)}`}>
												{paragraph}
											</p>
										))}
									</div>
								</CardContent>
							)}
						</Card>

						{/* Contract details — collapsed by default when assistant is open */}
						{showAiPanel ? (
							<div className="border-t border-slate-200 pt-2">
								<button
									type="button"
									onClick={() => setShowContractFacts((open) => !open)}
									className="flex w-full cursor-pointer items-center justify-between py-2 text-left"
								>
									<span className="text-sm font-semibold sidebar-gradient-text">
										Contract details
									</span>
									{showContractFacts ? (
										<ChevronDownIcon className="h-4 w-4 text-slate-500" />
									) : (
										<ChevronRight className="h-4 w-4 text-slate-500" />
									)}
								</button>
							</div>
						) : null}
						{(!showAiPanel || showContractFacts) && (
							<div className="flex flex-col lg:flex-row lg:space-x-6">
								{/* Left Column */}
								<div className="flex-1 space-y-4">
									<FactRow icon={Building} label="Office">
										<div className="text-sm text-gray-600">
											{contract.fullParentPathName || "N/A"}
										</div>
										{contract.officeAddress && (
											<div className="text-sm text-gray-600">
												{contract.officeAddress.city},{" "}
												{contract.officeAddress.state}{" "}
												{contract.officeAddress.zipcode}
											</div>
										)}
									</FactRow>

									<FactRow icon={File} label="Notice Type">
										<div className="text-sm text-gray-600">
											{contract.type || "N/A"}
										</div>
									</FactRow>

									<FactRow icon={File} label="NAICS Code">
										<div className="text-sm text-gray-600">
											{contract.naicsCode || "N/A"}
										</div>
									</FactRow>

									<FactRow icon={User} label="Primary Contact">
										<div className="text-sm text-gray-600">
											{contract.pointOfContact?.[0]?.fullName || "N/A"}
										</div>
										{contract.pointOfContact?.[0]?.email && (
											<div className="mt-1 flex items-center gap-1 text-xs text-gray-500">
												<Mail size={16} className="shrink-0" />
												{contract.pointOfContact[0].email}
											</div>
										)}
										{contract.pointOfContact?.[0]?.phone && (
											<div className="mt-1 flex items-center gap-1 text-xs text-gray-500">
												<Phone size={16} className="shrink-0" />
												{contract.pointOfContact[0].phone}
											</div>
										)}
									</FactRow>
								</div>

								{/* Vertical Divider */}
								<div className="hidden lg:block w-px bg-gray-300 self-stretch mx-3"></div>

								{/* Middle Column */}
								<div className="flex-1 space-y-4">
									<FactRow icon={Building} label="Buyer">
										<div className="text-sm text-gray-600">
											{contract.fullParentPathName || "N/A"}
										</div>
									</FactRow>

									<FactRow icon={MapPin} label="Location">
										<div className="text-sm text-gray-600">
											{contract.placeOfPerformance?.city?.name ||
												contract.officeAddress?.city ||
												"N/A"}
										</div>
										<div className="text-sm text-gray-600">
											{contract.placeOfPerformance?.state?.name ||
												contract.officeAddress?.state ||
												"N/A"}
										</div>
										<div className="text-sm text-gray-600">
											{contract.placeOfPerformance?.zip ||
												contract.officeAddress?.zipcode ||
												"N/A"}
										</div>
									</FactRow>

									<FactRow icon={File} label="FPDS Code">
										<div className="text-sm text-gray-600">
											{contract.classificationCode || "N/A"}
										</div>
									</FactRow>

									<FactRow icon={Shield} label="Set Aside">
										<div className="text-sm text-gray-600">
											{contract.typeOfSetAsideDescription || "None"}
										</div>
									</FactRow>
								</div>

								{/* Vertical Divider */}
								<div className="hidden lg:block w-px bg-gray-300 self-stretch mx-3"></div>

								{/* Right Column - Timeline */}
								<div className="flex-1 space-y-4">
									<div className="relative">
										{/* Timeline Line */}
										<div className="absolute left-[5px] top-5 bottom-5 w-0.5 h-[70px] bg-gray-300"></div>

										<div className="space-y-6">
											{/* Post Date */}
											<div className="flex items-start gap-4">
												<div className="w-3 h-3 border-2 border-cyan-500 rounded-full mt-1 flex-shrink-0"></div>
												<div className="flex-1">
													<div className="text-sm font-medium text-slate-700">
														POST DATE
													</div>
													<div className="text-lg font-semibold text-slate-700">
														{contract.postedDate
															? new Date(
																	contract.postedDate,
																).toLocaleDateString()
															: "N/A"}
													</div>
													<div className="text-sm text-gray-500">
														{contract.postedDate
															? getTimeAgo(contract.postedDate)
															: "N/A"}
													</div>
												</div>
											</div>

											{/* Due Date */}
											<div className="flex items-start gap-4">
												<div className="w-3 h-3 border-2 border-cyan-500 rounded-full mt-1 flex-shrink-0"></div>

												<div className="flex-1">
													<div className="text-sm font-medium text-slate-700">
														DUE DATE
													</div>
													<div className="text-lg font-semibold text-slate-700">
														{contract.responseDeadLine
															? new Date(
																	contract.responseDeadLine,
																).toLocaleDateString()
															: "N/A"}
													</div>
													<DueDateBadge dueDate={contract.responseDeadLine} />
												</div>
											</div>
										</div>
									</div>
								</div>
							</div>
						)}

						{/* Attachments Section */}
						{contractDetails?.attachments &&
							contractDetails.attachments.length > 0 && (
								<Card className="border border-light-300 shadow-drop-1 rounded-xl bg-white/80 backdrop-blur">
									<CardHeader className="pb-3">
										<CardTitle className="text-lg flex items-center gap-2 sidebar-gradient-text font-semibold">
											<FileText className="h-5 w-5 text-cyan-600" />
											Attachments
										</CardTitle>
									</CardHeader>
									<CardContent>
										<div className="space-y-3">
											{contractDetails.attachments.map(
												(
													attachment: {
														title: string;
														url: string;
														type?: string;
													},
													index: number,
												) => (
													<div
														key={index}
														className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
													>
														<div className="flex items-center gap-3">
															{getFileIcon(attachment.title)}
															<div>
																<div className="text-sm font-medium text-slate-700">
																	{attachment.title}
																</div>
																{attachment.type && (
																	<div className="text-xs text-gray-500">
																		({attachment.type})
																	</div>
																)}
															</div>
														</div>
														<div className="flex items-center gap-2">
															<Button
																variant="outline"
																size="sm"
																className="shadow-drop-1 border-cyan-500 hover:border-cyan-600 focus:border-cyan-600"
															>
																<Bot className="h-4 w-4" />
																Summarize
															</Button>
															<Button
																variant="outline"
																size="sm"
																className="shadow-drop-1 border-cyan-500 hover:border-cyan-600 focus:border-cyan-600"
															>
																<Download className="h-4 w-4" />
																Download
															</Button>
														</div>
													</div>
												),
											)}
										</div>
									</CardContent>
								</Card>
							)}
					</div>

					{/* Right AI panel — slides in from the right; left content pushes left */}
					<aside
						className={cn(
							"flex h-full shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-light-400/30 transition-[width] duration-300 ease-in-out motion-reduce:transition-none",
							showAiPanel
								? "w-full max-w-xl pointer-events-auto sm:w-lg lg:w-xl"
								: "w-0 border-l-0 pointer-events-none",
						)}
						aria-hidden={!showAiPanel}
					>
						{/* Fixed inner width so content does not reflow while the rail opens */}
						<div className="flex h-full w-full max-w-xl flex-col sm:w-lg lg:w-xl">
							{/* ── Header (always visible) ── */}
							<div className="shrink-0 border-b border-slate-200 bg-white/80 backdrop-blur">
								<div className="flex items-center justify-between gap-2 px-4 py-3">
									<h3 className="flex min-w-0 items-center gap-2 font-bold sidebar-gradient-text">
										<AssistantAvatar size="sm" alt="" />
										<span className="truncate">CAALM Contract Assistant</span>
									</h3>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-8 w-8 shrink-0 cursor-pointer text-slate-600 hover:bg-white/50 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-navy-blue/40"
										aria-label="Close assistant"
										onClick={() => setShowAiPanel(false)}
									>
										<X className="h-4 w-4" />
									</Button>
								</div>
								{aiAnalysis && (
									<>
										<div className="flex items-start justify-between gap-2 px-4 pb-2">
											<div className="min-w-0">
												<p className="truncate text-sm font-semibold text-slate-700">
													{contract.title}
												</p>
												<p className="text-xs text-slate-500">
													{contract.fullParentPathName
														?.split(".")
														.slice(0, 3)
														.map((s) =>
															s
																.trim()
																.toLowerCase()
																.replace(/\b(\w)/g, (c) => c.toUpperCase()),
														)
														.join(" › ")}
													{analysisTime
														? ` · Analyzed ${analysisTime}`
														: ""}
												</p>
											</div>
											{contract.uiLink && (
												<a
													href={contract.uiLink}
													target="_blank"
													rel="noopener noreferrer"
													className="shrink-0 text-xs font-medium text-[#078FAB] hover:underline"
												>
													View on SAM.gov ↗
												</a>
											)}
										</div>
										<div className="flex items-center justify-between gap-2 px-4 pb-3">
											<div className="flex gap-0.5 rounded-full border border-slate-200 bg-slate-100 p-0.5">
												<button
													type="button"
													onClick={() => setActiveTab("analysis")}
													className={cn(
														"rounded-full px-4 py-1 text-xs font-semibold transition-colors",
														activeTab === "analysis"
															? "bg-white shadow-sm text-navy-blue"
															: "text-slate-500 hover:text-slate-700",
													)}
												>
													Analysis
												</button>
												<button
													type="button"
													onClick={() => setActiveTab("ask")}
													className={cn(
														"rounded-full px-4 py-1 text-xs font-semibold transition-colors",
														activeTab === "ask"
															? "bg-white shadow-sm text-navy-blue"
															: "text-slate-500 hover:text-slate-700",
													)}
												>
													Ask CAALM
												</button>
											</div>
											<div className="flex items-center gap-1.5">
												<Button
													type="button"
													variant="ghost"
													size="icon"
													className="h-7 w-7 text-slate-500 hover:text-slate-700"
													onClick={() => void performAIAnalysis()}
													disabled={isAnalyzing}
													title="Re-run analysis"
												>
													{isAnalyzing ? (
														<Loader2 className="h-3.5 w-3.5 animate-spin" />
													) : (
														<RefreshCw className="h-3.5 w-3.5" />
													)}
												</Button>
												<Button
													size="sm"
													disabled={!canCreateProposal || isCreatingProposal || !contract}
													className="btn-primary h-7 rounded-full gap-1 px-3 text-xs"
													title={
														canCreateProposal
															? "Start a proposal from this solicitation"
															: "You need permission to create proposals"
													}
													data-testid="generate-proposal-button"
													onClick={() => void handleGenerateProposal()}
												>
													{isCreatingProposal ? (
														<Loader2 className="h-3.5 w-3.5 animate-spin" />
													) : null}
													{isCreatingProposal
														? "Generating…"
														: "Generate proposal"}
												</Button>
											</div>
										</div>
									</>
								)}
							</div>

							{/* ── Body ── */}
							{!aiAnalysis ? (
								<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
									{isAnalyzing ? (
										<>
											<Loader2 className="h-5 w-5 animate-spin text-navy-blue" />
											<p className="text-sm text-slate-500">
												Analyzing this contract…
											</p>
										</>
									) : (
										<>
											<p className="text-sm text-slate-500">
												Run analysis to open the assistant.
											</p>
											<Button
												onClick={performAIAnalysis}
												disabled={isAnalyzing}
												className="shadow-drop-1 primary-btn"
											>
												<Lightbulb className="h-4 w-4" />
												Analyze Document
											</Button>
										</>
									)}
								</div>
							) : activeTab === "analysis" ? (
								<>
									<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
										<ContractAnalysisCards analysis={aiAnalysis} />
									</div>
									{/* ── Footer: starter prompts + composer ── */}
									<div className="shrink-0 space-y-3 border-t border-slate-200 bg-white p-4">
										{starterPrompts.length > 0 && (
											<div
												className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
												onWheel={(e) => {
													e.preventDefault();
													(e.currentTarget as HTMLElement).scrollLeft += e.deltaY;
												}}
											>
												{starterPrompts.map((p) => (
													<button
														key={p.label}
														type="button"
														className="caalm-chip-hover shrink-0 cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium whitespace-nowrap text-slate-700 transition-all duration-200"
														onClick={() => handleSendMessage(p.prompt)}
													>
														{p.label}
													</button>
												))}
											</div>
										)}
										<AskCaalmComposer
											loading={isAiLoading || isAnalyzing}
											onSend={handleSendMessage}
										/>
										<p className="text-center text-xs text-slate-500">
											AI can make mistakes. Check answers against the notice.
										</p>
									</div>
								</>
							) : (
								<ContractAssistantChat
									messages={contractMessages}
									starterPrompts={starterPrompts}
									suggestedQuestions={suggestedQuestions}
									loading={isAiLoading}
									analyzing={isAnalyzing}
									onSend={sendContractMessage}
								/>
							)}
						</div>
					</aside>
				</div>
			</DialogContent>
		</Dialog>
	);
};

export default ContractDocumentViewer;
