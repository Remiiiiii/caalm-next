"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { PROFILE_AVATAR_PLACEHOLDER } from "@/lib/user/displayAvatar";
import { cn } from "@/lib/utils";

/** Mark loaded for cached images that skip a late onLoad listener. */
function markIfAlreadyDecoded(
	node: HTMLImageElement | null,
	onReady: () => void,
) {
	if (!node) return;
	if (node.complete && node.naturalWidth > 0) {
		onReady();
	}
}

// Export color generation logic so it can be shared
export const AVATAR_COLORS = [
	"#2563eb", // blue-600
	"#16a34a", // green-600
	"#9333ea", // purple-600
	"#db2777", // pink-600
	"#4f46e5", // indigo-600
	"#ca8a04", // yellow-600
	"#dc2626", // red-600
	"#0d9488", // teal-600
	"#ea580c", // orange-600
];

/**
 * Generate avatar color for a given user ID
 * This is the single source of truth for avatar colors across the app
 * Uses the same logic as ProfilePicture/Avatar component
 */
export const getAvatarColor = (userId?: string | null): string => {
	// Generate a more diverse color index using multiple characters from userId
	const seed = userId?.trim() || "user";
	const hash = seed.split("").reduce((acc, char) => {
		return acc + char.charCodeAt(0);
	}, 0);
	const colorIndex = hash % AVATAR_COLORS.length;
	return AVATAR_COLORS[colorIndex];
};

/** Photo ring — same tokens as ProfilePicture (DashboardHeader). */
export const AVATAR_PHOTO_RING_GRADIENT =
	"linear-gradient(135deg, #12477d 0%, #03afbf 100%)";
export const AVATAR_PHOTO_RING_PAD = "3px";
export const AVATAR_PHOTO_INNER_BORDER = "border-2 border-[#FCFEFF]";

interface AvatarProps {
	name?: string;
	userId?: string;
	size?: "xs" | "sm" | "md" | "lg";
	className?: string;
	showName?: boolean;
	/** When set (and loads), show the photo instead of initials. */
	imageUrl?: string | null;
}

const Avatar: React.FC<AvatarProps> = ({
	name,
	userId,
	size = "md",
	className,
	showName = false,
	imageUrl,
}) => {
	const [imageFailed, setImageFailed] = useState(false);
	const [imageLoaded, setImageLoaded] = useState(false);

	useEffect(() => {
		setImageFailed(false);
		setImageLoaded(false);
	}, [imageUrl]);

	// Generate initials from full name, handle undefined/null names
	const initials =
		name && typeof name === "string"
			? name
					.split(" ")
					.map((part) => part.charAt(0))
					.join("")
					.toUpperCase()
					.slice(0, 2)
			: "U"; // Default to 'U' for User if name is undefined

	// Use the shared color generation function
	const avatarColor = getAvatarColor(userId);
	const hasRemoteImage = Boolean(imageUrl) && !imageFailed;
	const showRemoteImage = hasRemoteImage && imageLoaded;

	// Size classes
	const sizeClasses = {
		xs: "w-5 h-5 text-[10px]",
		sm: "w-7 h-7 text-xs",
		md: "w-8 h-8 text-sm",
		lg: "w-12 h-12 text-lg",
	};

	return (
		<div className={cn("flex items-center gap-2", className)}>
			{hasRemoteImage ? (
				<div
					className={cn(
						"rounded-full overflow-hidden relative shrink-0",
						sizeClasses[size],
					)}
					style={{
						// Longhand only: avoid mixing `background` with `backgroundColor` across photo/initials re-renders
						backgroundImage: showRemoteImage
							? AVATAR_PHOTO_RING_GRADIENT
							: "none",
						backgroundColor: showRemoteImage ? "transparent" : "#d1d5db",
						padding: AVATAR_PHOTO_RING_PAD,
					}}
				>
					{!showRemoteImage && (
						// eslint-disable-next-line @next/next/no-img-element -- static local placeholder
						<img
							src={PROFILE_AVATAR_PLACEHOLDER}
							alt=""
							aria-hidden
							className="pointer-events-none absolute inset-0 m-auto h-[58%] w-[58%] object-contain"
						/>
					)}
					{/* eslint-disable-next-line @next/next/no-img-element -- remote Appwrite / CDN URLs */}
					<img
						ref={(node) =>
							markIfAlreadyDecoded(node, () => setImageLoaded(true))
						}
						src={imageUrl || ""}
						alt=""
						className={cn(
							"relative h-full w-full rounded-full object-cover",
							AVATAR_PHOTO_INNER_BORDER,
							showRemoteImage ? "opacity-100" : "opacity-0",
						)}
						referrerPolicy="no-referrer"
						onLoad={() => setImageLoaded(true)}
						onError={() => setImageFailed(true)}
					/>
				</div>
			) : (
				<div
					className={cn(
						"rounded-full flex items-center justify-center text-white font-medium shrink-0",
						sizeClasses[size],
					)}
					style={{
						backgroundImage: "none",
						backgroundColor: avatarColor,
					}}
				>
					{initials}
				</div>
			)}
			{showName && <span className="text-sm text-slate-700">{name}</span>}
		</div>
	);
};

export default Avatar;
