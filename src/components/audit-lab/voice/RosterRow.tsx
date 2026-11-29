"use client";

import { ChevronLeft, ChevronRight, User } from "lucide-react";
import {
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import type { ReviewSessionParticipantRow } from "@/lib/audit-lab/types";
import {
	dragReleaseIndex,
	isOnSnapPoint,
	nearestSnapIndex,
	ROSTER_SNAP_EPSILON,
	type RosterEdgeState,
	rosterEdgeState,
	rosterEndPadding,
	snapTarget,
} from "@/lib/audit-lab/voice/roster-scroll";
import { cn } from "@/lib/utils";

const ROLE_LABEL: Record<ReviewSessionParticipantRow["role"], string> = {
	facilitator: "Facilitator",
	mock_auditor: "Mock auditor",
	interviewee: "Interviewee",
	observer: "Observer",
};

/** Role pill color: teal/bright-cyan pair stays reserved for the AI auditor and interviewee emphasis; facilitator gets the paused-amber token; observer stays neutral. */
function rolePillClass(role: ReviewSessionParticipantRow["role"]) {
	return cn(
		"voice-call-role-pill",
		role === "facilitator" && "voice-call-role-pill-facilitator",
		role === "interviewee" && "voice-call-role-pill-interviewee",
		role === "mock_auditor" && "voice-call-role-pill-mock_auditor",
	);
}

/** One row inside the Participants popover (dark surface, matches the live window). */
export function RosterRow({
	participant,
}: {
	participant: ReviewSessionParticipantRow;
}) {
	const joined = participant.connectionState === "joined";
	return (
		<div className="flex items-center gap-2 py-1.5 text-sm">
			<span
				className={cn(
					"h-2 w-2 shrink-0 rounded-full",
					joined ? "bg-[#22c55e]" : "bg-white/20",
				)}
				aria-hidden
			/>
			<span className="min-w-0 flex-1 truncate font-medium text-[#e2e8f0]">
				{participant.name || participant.email || "Participant"}
			</span>
			<span className={rolePillClass(participant.role)}>
				{ROLE_LABEL[participant.role]}
			</span>
		</div>
	);
}

/** Wait this long after the last scroll event before checking the strip settled on a chip. */
const SETTLE_DELAY_MS = 140;
/** Wheel delta (px) that counts as one notch → one chip. */
const WHEEL_STEP_PX = 40;
/** Ignore further wheel notches while the previous step is still gliding. */
const WHEEL_LOCK_MS = 260;

function prefersReducedMotion() {
	return (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Horizontally scrollable strip of participant cards below the stage.
 *
 * Overflow behavior (Participant Row Overflow spec): the strip snaps so a whole
 * chip always rests flush to its left edge, after any input (scroll, trackpad,
 * click-drag, mouse wheel, chevrons). 36px edge fades and hover chevrons show
 * only on a side that still hides chips; the left chevron isn't rendered until
 * the strip has moved past the first participant. No scrollbar.
 */
export function RosterStrip({
	participants,
}: {
	participants: ReviewSessionParticipantRow[];
}) {
	const visible = participants.filter((p) => p.role !== "mock_auditor");
	const visibleKey = visible.map((p) => p.$id).join("|");

	const scrollRef = useRef<HTMLDivElement | null>(null);
	const leftBtnRef = useRef<HTMLButtonElement | null>(null);
	const rightBtnRef = useRef<HTMLButtonElement | null>(null);
	const dragRef = useRef<{
		pointerId: number;
		startX: number;
		startScrollLeft: number;
		moved: boolean;
	} | null>(null);
	const suppressClickRef = useRef(false);
	const settleTimerRef = useRef<number | null>(null);
	const [isDragging, setIsDragging] = useState(false);
	const [edges, setEdges] = useState<RosterEdgeState>({
		overflows: false,
		atStart: true,
		atEnd: true,
	});

	const items = useCallback(
		() =>
			Array.from(
				scrollRef.current?.querySelectorAll<HTMLElement>(
					"[data-roster-chip]",
				) ?? [],
			),
		[],
	);

	/**
	 * scrollLeft at which each chip sits flush with the left edge. Uses layout
	 * offsets (the strip is the chips' offsetParent), not getBoundingClientRect,
	 * so the live window's scale-in animation can't skew the measurements.
	 */
	const snapPoints = useCallback(
		() => items().map((c) => c.offsetLeft),
		[items],
	);

	const maxScroll = useCallback(() => {
		const el = scrollRef.current;
		return el ? el.scrollWidth - el.clientWidth : 0;
	}, []);

	const syncEdges = useCallback(() => {
		const el = scrollRef.current;
		if (!el) return;
		const next = rosterEdgeState(el.scrollLeft, maxScroll());
		setEdges((prev) =>
			prev.overflows === next.overflows &&
			prev.atStart === next.atStart &&
			prev.atEnd === next.atEnd
				? prev
				: next,
		);
	}, [maxScroll]);

	const scrollToIndex = useCallback(
		(i: number) => {
			const el = scrollRef.current;
			if (!el) return;
			el.scrollTo({
				left: snapTarget(snapPoints(), i, maxScroll()),
				behavior: prefersReducedMotion() ? "auto" : "smooth",
			});
		},
		[maxScroll, snapPoints],
	);

	const step = useCallback(
		(dir: 1 | -1) => {
			const el = scrollRef.current;
			if (!el) return;
			scrollToIndex(nearestSnapIndex(snapPoints(), el.scrollLeft) + dir);
		},
		[scrollToIndex, snapPoints],
	);

	/** Pad after the last chip so the furthest stop is a chip edge too. */
	const fitEnd = useCallback(() => {
		const last = items().at(-1);
		if (!last) return;
		last.style.marginRight = "0px";
		const points = snapPoints();
		let margin = rosterEndPadding(points, maxScroll());
		// Inner content can overflow the last chip's box, so a margin doesn't
		// always move the track end 1:1. Re-measure and correct a few times.
		for (let i = 0; i < 3 && margin > 0; i++) {
			last.style.marginRight = `${margin}px`;
			const extra = rosterEndPadding(points, maxScroll());
			if (extra <= 0) break;
			margin += extra;
		}
		syncEdges();
	}, [items, maxScroll, snapPoints, syncEdges]);

	/** Safety net: if scrolling stopped between chips, glide to the nearest one. */
	const settle = useCallback(() => {
		const el = scrollRef.current;
		if (!el || dragRef.current) return;
		const points = snapPoints();
		if (!isOnSnapPoint(points, el.scrollLeft, maxScroll())) {
			scrollToIndex(nearestSnapIndex(points, el.scrollLeft));
		}
	}, [maxScroll, scrollToIndex, snapPoints]);

	function handleScroll() {
		syncEdges();
		if (settleTimerRef.current !== null)
			window.clearTimeout(settleTimerRef.current);
		settleTimerRef.current = window.setTimeout(settle, SETTLE_DELAY_MS);
	}

	// Re-fit whenever the strip resizes or someone joins/leaves (visibleKey).
	useLayoutEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		fitEnd();
		// Chips are observed too: a web font finishing or a name change resizes
		// them without resizing the strip itself.
		const ro = new ResizeObserver(() => fitEnd());
		ro.observe(el);
		for (const chip of items()) ro.observe(chip);
		return () => ro.disconnect();
	}, [fitEnd, items, visibleKey]);

	// Native listeners: wheel must be non-passive to map vertical wheel → one chip.
	useEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		let acc = 0;
		let lockUntil = 0;
		function onWheel(e: WheelEvent) {
			if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
			const dir = e.deltaY > 0 ? 1 : -1;
			const max = el.scrollWidth - el.clientWidth;
			const canMove =
				dir > 0
					? el.scrollLeft < max - ROSTER_SNAP_EPSILON
					: el.scrollLeft > ROSTER_SNAP_EPSILON;
			if (!canMove) {
				acc = 0;
				return; // let the page scroll once the strip hits an end
			}
			e.preventDefault();
			const now = Date.now();
			if (now < lockUntil) return;
			acc += e.deltaMode === 1 ? e.deltaY * WHEEL_STEP_PX : e.deltaY;
			if (Math.abs(acc) >= WHEEL_STEP_PX) {
				acc = 0;
				lockUntil = now + WHEEL_LOCK_MS;
				step(dir);
			}
		}
		function onScrollEnd() {
			if (settleTimerRef.current !== null)
				window.clearTimeout(settleTimerRef.current);
			settle();
		}
		el.addEventListener("wheel", onWheel, { passive: false });
		el.addEventListener("scrollend", onScrollEnd);
		return () => {
			el.removeEventListener("wheel", onWheel);
			el.removeEventListener("scrollend", onScrollEnd);
			if (settleTimerRef.current !== null)
				window.clearTimeout(settleTimerRef.current);
		};
	}, [settle, step]);

	// A chevron unmounts when its edge is reached; keep keyboard focus in the strip.
	const showLeft = edges.overflows && !edges.atStart;
	const showRight = edges.overflows && !edges.atEnd;
	const focusedChevronRef = useRef<"left" | "right" | null>(null);
	useEffect(() => {
		const lost = focusedChevronRef.current;
		const active = document.activeElement;
		if (!lost || (active && active !== document.body)) return;
		if (lost === "right" && !showRight) leftBtnRef.current?.focus();
		if (lost === "left" && !showLeft) rightBtnRef.current?.focus();
	}, [showLeft, showRight]);

	function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
		const el = scrollRef.current;
		// Touch and pen use native scrolling, which snaps on its own.
		if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
		dragRef.current = {
			pointerId: e.pointerId,
			startX: e.clientX,
			startScrollLeft: el.scrollLeft,
			moved: false,
		};
		setIsDragging(true);
		el.setPointerCapture(e.pointerId);
	}

	function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
		const el = scrollRef.current;
		const drag = dragRef.current;
		if (!drag || !el) return;
		const dx = e.clientX - drag.startX;
		if (Math.abs(dx) > 3) drag.moved = true;
		el.scrollLeft = drag.startScrollLeft - dx;
	}

	function endDrag(e: PointerEvent<HTMLDivElement>) {
		const el = scrollRef.current;
		const drag = dragRef.current;
		if (!drag || !el) return;
		dragRef.current = null;
		suppressClickRef.current = drag.moved;
		if (el.hasPointerCapture(e.pointerId))
			el.releasePointerCapture(e.pointerId);
		const points = snapPoints();
		const max = maxScroll();
		const target = snapTarget(
			points,
			dragReleaseIndex(points, el.scrollLeft, drag.startScrollLeft),
			max,
		);
		if (Math.abs(target - el.scrollLeft) <= ROSTER_SNAP_EPSILON) {
			setIsDragging(false);
			return;
		}
		// Snap stays off while dragging; glide to the chip, then turn it back on.
		el.scrollTo({
			left: target,
			behavior: prefersReducedMotion() ? "auto" : "smooth",
		});
		let done = false;
		const restore = () => {
			if (done) return;
			done = true;
			el.removeEventListener("scrollend", restore);
			setIsDragging(false);
		};
		el.addEventListener("scrollend", restore);
		window.setTimeout(restore, 500);
	}

	if (visible.length === 0) return null;
	return (
		<div className="voice-call-roster relative">
			<div
				ref={scrollRef}
				className={cn(
					"voice-call-roster-strip relative flex gap-2 overflow-x-auto",
					isDragging
						? "voice-call-roster-strip-dragging cursor-grabbing select-none"
						: "cursor-grab",
				)}
				data-fade-left={showLeft ? "" : undefined}
				data-fade-right={showRight ? "" : undefined}
				role="list"
				aria-label="Participants"
				onScroll={handleScroll}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={endDrag}
				onPointerCancel={endDrag}
				onClickCapture={(e) => {
					if (suppressClickRef.current) {
						suppressClickRef.current = false;
						e.preventDefault();
						e.stopPropagation();
					}
				}}
				onDragStart={(e) => e.preventDefault()}
			>
				{visible.map((p) => (
					<div
						key={p.$id}
						role="listitem"
						data-roster-chip=""
						className="voice-call-roster-chip flex shrink-0 flex-col items-center gap-1.5"
					>
						<div className="voice-call-roster-card">
							<span className="voice-call-roster-icon" aria-hidden>
								<User className="h-4 w-4" />
							</span>
							<span className="voice-call-roster-name max-w-20 truncate">
								{p.name || p.email || "Participant"}
							</span>
						</div>
						<span className={rolePillClass(p.role)}>{ROLE_LABEL[p.role]}</span>
					</div>
				))}
			</div>
			{showLeft ? (
				<button
					ref={leftBtnRef}
					type="button"
					className="voice-call-roster-nav left-[-6px]"
					aria-label="Show previous participant"
					onClick={() => step(-1)}
					onFocus={() => {
						focusedChevronRef.current = "left";
					}}
					onBlur={(e) => {
						// Unmounting a focused button blurs with no relatedTarget; keep the
						// marker then so focus can move to the other chevron.
						if (e.relatedTarget) focusedChevronRef.current = null;
					}}
				>
					<ChevronLeft className="h-3.5 w-3.5" aria-hidden />
				</button>
			) : null}
			{showRight ? (
				<button
					ref={rightBtnRef}
					type="button"
					className="voice-call-roster-nav right-[-6px]"
					aria-label="Show next participant"
					onClick={() => step(1)}
					onFocus={() => {
						focusedChevronRef.current = "right";
					}}
					onBlur={(e) => {
						// Unmounting a focused button blurs with no relatedTarget; keep the
						// marker then so focus can move to the other chevron.
						if (e.relatedTarget) focusedChevronRef.current = null;
					}}
				>
					<ChevronRight className="h-3.5 w-3.5" aria-hidden />
				</button>
			) : null}
		</div>
	);
}
