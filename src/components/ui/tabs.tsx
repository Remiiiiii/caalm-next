"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as React from "react";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null) {
	if (typeof ref === "function") ref(value);
	else if (ref) ref.current = value;
}

const TabsList = React.forwardRef<
	React.ElementRef<typeof TabsPrimitive.List>,
	React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, style, ...props }, ref) => {
	const listRef = React.useRef<HTMLDivElement>(null);
	const [selectedIndex, setSelectedIndex] = React.useState(0);
	const [tabCount, setTabCount] = React.useState(() =>
		Math.max(
			React.Children.toArray(children).filter(React.isValidElement).length,
			1,
		),
	);

	const syncThumb = React.useCallback(() => {
		const root = listRef.current;
		if (!root) return;
		const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'));
		const nextCount = Math.max(tabs.length, 1);
		const nextIndex = tabs.findIndex(
			(tab) => tab.getAttribute("data-state") === "active",
		);
		setTabCount(nextCount);
		setSelectedIndex(nextIndex < 0 ? 0 : nextIndex);
	}, []);

	React.useLayoutEffect(() => {
		syncThumb();
		const root = listRef.current;
		if (!root) return;
		const observer = new MutationObserver(syncThumb);
		observer.observe(root, {
			attributes: true,
			childList: true,
			subtree: true,
			attributeFilter: ["data-state", "aria-selected"],
		});
		return () => observer.disconnect();
	}, [syncThumb, children]);

	const count = Math.max(tabCount, 1);

	return (
		<nav>
			<TabsPrimitive.List
				ref={(node) => {
					listRef.current = node;
					assignRef(ref, node);
				}}
				className={cn("segmented-toggle w-full", className)}
				style={{
					display: "grid",
					gridTemplateColumns: `repeat(${count}, minmax(max-content, 1fr))`,
					...style,
				}}
				{...props}
			>
				<span
					aria-hidden
					className="segmented-toggle-thumb"
					style={{
						top: "var(--segmented-toggle-pad)",
						bottom: "var(--segmented-toggle-pad)",
						left: "var(--segmented-toggle-pad)",
						width: `calc((100% - 2 * var(--segmented-toggle-pad)) / ${count})`,
						transform: `translateX(${selectedIndex * 100}%)`,
					}}
				/>
				{children}
			</TabsPrimitive.List>
		</nav>
	);
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
	React.ElementRef<typeof TabsPrimitive.Trigger>,
	React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
	<TabsPrimitive.Trigger
		ref={ref}
		className={cn("segmented-toggle-item px-3", className)}
		{...props}
	/>
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
	React.ElementRef<typeof TabsPrimitive.Content>,
	React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
	<TabsPrimitive.Content
		ref={ref}
		className={cn(
			"mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
			className,
		)}
		{...props}
	/>
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsContent, TabsList, TabsTrigger };
