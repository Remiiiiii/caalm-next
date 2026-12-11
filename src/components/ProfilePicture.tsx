"use client";

import type { Models } from "appwrite";
import { Camera, Trash2, Upload } from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import Avatar, {
	AVATAR_PHOTO_INNER_BORDER,
	AVATAR_PHOTO_RING_GRADIENT,
	AVATAR_PHOTO_RING_PAD,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	AppDropdownMenuContent,
	AppDropdownMenuItem,
	DropdownMenu,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { PROFILE_AVATAR_PLACEHOLDER } from "@/lib/user/displayAvatar";
import {
	cn,
	getProfilePictureUrl,
	resolveAvatarDisplayUrl,
	resolveStoredAvatarFileId,
} from "@/lib/utils";

interface ProfilePictureProps {
	user: Models.User<Models.Preferences> | null;
	size?: "sm" | "md" | "lg";
	className?: string;
	editable?: boolean;
}

type ProfileImageUser = Models.User<Models.Preferences> & {
	avatar?: string | null;
	profileImageId?: string | null;
	fullName?: string;
};

/** Resolve a displayable image URL from prefs, avatar URL, or storage file id. */
function resolveProfileImageUrl(
	user: ProfileImageUser | null | undefined,
): string | null {
	if (!user) return null;

	const prefs = user.prefs as
		| (Models.Preferences & {
				profileImage?: string | null;
				profileImageId?: string | null;
		  })
		| undefined;

	const fromFile = resolveAvatarDisplayUrl({
		avatar: user.avatar,
		profileImageId:
			user.profileImageId?.trim() ||
			prefs?.profileImageId?.trim() ||
			resolveStoredAvatarFileId(user),
	});
	if (fromFile) return fromFile;

	const prefUrl = prefs?.profileImage?.trim();
	if (
		prefUrl &&
		prefUrl.startsWith("/api/user/profile-picture") &&
		!prefUrl.includes("avatar-placeholder") &&
		!prefUrl.includes("/assets/images/user.png")
	) {
		return prefUrl;
	}

	return getProfilePictureUrl(resolveStoredAvatarFileId(user));
}

const ProfilePicture: React.FC<ProfilePictureProps> = ({
	user,
	size = "md",
	className,
	editable = true,
}) => {
	const [isUploading, setIsUploading] = useState(false);
	const [profileImageUrl, setProfileImageUrl] = useState<string | null>(() =>
		resolveProfileImageUrl(user as ProfileImageUser | null),
	);
	const [profileImageLoaded, setProfileImageLoaded] = useState(false);
	const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const lastImageUrlRef = useRef<string | null>(profileImageUrl);
	const { toast } = useToast();
	const { refreshUser } = useAuth();

	// Size configurations
	const sizeConfig = {
		sm: {
			container: "w-8 h-8",
			text: "text-xs",
			icon: "w-3 h-3",
		},
		md: {
			container: "w-10 h-10",
			text: "text-sm",
			icon: "w-4 h-4",
		},
		lg: {
			container: "w-12 h-12",
			text: "text-base",
			icon: "w-5 h-5",
		},
	};

	const config = sizeConfig[size];

	// Keep local URL in sync with user record (prefs URL, avatar file id, etc.)
	useEffect(() => {
		const imageUrl = resolveProfileImageUrl(user as ProfileImageUser | null);
		const nextUrl = imageUrl || uploadedImageUrl || null;

		if (lastImageUrlRef.current !== nextUrl) {
			lastImageUrlRef.current = nextUrl;
			setProfileImageLoaded(false);
			setProfileImageUrl(nextUrl);
		}

		if (imageUrl && uploadedImageUrl && uploadedImageUrl === imageUrl) {
			setUploadedImageUrl(null);
		}
	}, [user, uploadedImageUrl]);

	const handleFileSelect = () => {
		fileInputRef.current?.click();
	};

	const handleFileChange = async (
		event: React.ChangeEvent<HTMLInputElement>,
	) => {
		const file = event.target.files?.[0];
		if (!file || !user) return;

		// Validate file type
		if (!file.type.startsWith("image/")) {
			toast({
				title: "Invalid file type",
				description: "Please select an image file.",
				variant: "destructive",
			});
			return;
		}

		// Validate file size (max 5MB)
		if (file.size > 5 * 1024 * 1024) {
			toast({
				title: "File too large",
				description: "Please select an image smaller than 5MB.",
				variant: "destructive",
			});
			return;
		}

		setIsUploading(true);

		try {
			const formData = new FormData();
			formData.append("file", file);
			formData.append("userId", user.$id);
			formData.append("type", "profile-picture");

			const response = await fetch("/api/user/profile-picture", {
				method: "POST",
				body: formData,
			});

			if (!response.ok) {
				let errorMessage = `Upload failed with status ${response.status}`;

				try {
					// Clone the response to avoid "body stream already read" error
					const responseClone = response.clone();
					const errorData = await responseClone.json();
					errorMessage = errorData.error || errorMessage;
				} catch (_parseError) {
					// If response is not JSON, try to get text from original response
					try {
						const errorText = await response.text();
						errorMessage = errorText || errorMessage;
					} catch (textError) {
						console.error("Failed to parse error response:", textError);
					}
				}

				throw new Error(errorMessage);
			}

			const result = await response.json();

			// Set the uploaded image URL immediately from the API response
			setProfileImageLoaded(false);
			setUploadedImageUrl(result.imageUrl);
			setProfileImageUrl(result.imageUrl);

			// Refresh user data to sync with backend
			// Add a small delay to ensure database update is propagated
			await new Promise((resolve) => setTimeout(resolve, 200));
			await refreshUser();

			toast({
				title: "Profile picture updated",
				description: "Your profile picture has been updated successfully.",
			});
		} catch (error) {
			console.error("Upload failed:", error);
			toast({
				title: "Upload failed",
				description: "Failed to upload profile picture. Please try again.",
				variant: "destructive",
			});
		} finally {
			setIsUploading(false);
			// Reset file input
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	};

	const handleDeletePicture = async () => {
		if (!user) return;

		setIsUploading(true);

		try {
			const response = await fetch("/api/user/profile-picture", {
				method: "DELETE",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ userId: user.$id }),
			});

			if (!response.ok) {
				throw new Error("Failed to delete profile picture");
			}

			setUploadedImageUrl(null);
			setProfileImageUrl(null);

			// Refresh user data to clear the profile image
			await new Promise((resolve) => setTimeout(resolve, 200));
			await refreshUser();

			toast({
				title: "Profile picture removed",
				description: "Your profile picture has been removed successfully.",
			});
		} catch (error) {
			console.error("Delete failed:", error);
			toast({
				title: "Delete failed",
				description: "Failed to remove profile picture. Please try again.",
				variant: "destructive",
			});
		} finally {
			setIsUploading(false);
		}
	};

	if (!user) {
		return (
			<div
				className={cn(
					"rounded-full bg-gray-200 flex items-center justify-center",
					config.container,
					className,
				)}
			>
				<span className={cn("text-gray-500 font-medium", config.text)}>?</span>
			</div>
		);
	}

	const sizePx = { sm: 32, md: 40, lg: 48 } as const;

	const avatarContent = profileImageUrl ? (
		<div
			className={cn(
				"rounded-full overflow-hidden relative shrink-0",
				config.container,
				className,
			)}
			style={{
				// Longhand only: match Avatar (no shorthand `background` vs `backgroundColor`)
				backgroundImage: profileImageLoaded
					? AVATAR_PHOTO_RING_GRADIENT
					: "none",
				backgroundColor: profileImageLoaded ? "transparent" : "#d1d5db",
				padding: AVATAR_PHOTO_RING_PAD,
				width: sizePx[size],
				height: sizePx[size],
			}}
		>
			{!profileImageLoaded && (
				// eslint-disable-next-line @next/next/no-img-element -- static local placeholder
				<img
					src={PROFILE_AVATAR_PLACEHOLDER}
					alt=""
					aria-hidden
					className="rounded-full pointer-events-none absolute inset-0 m-auto h-[85%] w-[85%] object-contain"
				/>
			)}
			{/* eslint-disable-next-line @next/next/no-img-element -- remote Appwrite / CDN URLs */}
			<img
				ref={(node) => {
					if (node?.complete && node.naturalWidth > 0) {
						setProfileImageLoaded(true);
					}
				}}
				src={profileImageUrl}
				alt={(user as ProfileImageUser).fullName || user.name || "Profile"}
				className={cn(
					"relative h-full w-full rounded-full object-cover",
					AVATAR_PHOTO_INNER_BORDER,
					profileImageLoaded ? "opacity-100" : "opacity-0",
				)}
				referrerPolicy="no-referrer"
				onLoad={() => setProfileImageLoaded(true)}
				onError={() => {
					setProfileImageLoaded(false);
					setProfileImageUrl(null);
				}}
			/>
		</div>
	) : (
		<Avatar
			name={user.name || ""}
			userId={user.$id}
			size={size}
			className={className}
		/>
	);

	if (!editable) {
		return avatarContent;
	}

	return (
		<div className="relative">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						className={cn(
							"relative overflow-visible rounded-full p-0 hover:opacity-80 transition-opacity",
							config.container,
						)}
						disabled={isUploading}
						aria-label="Profile picture"
					>
						{avatarContent}
						<div className="absolute inset-0 rounded-full bg-black/20 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
							<Camera className={cn("text-white", config.icon)} />
						</div>
					</Button>
				</DropdownMenuTrigger>
				<AppDropdownMenuContent align="end" className="w-48">
					<AppDropdownMenuItem
						icon={Upload}
						onClick={handleFileSelect}
						disabled={isUploading}
					>
						{profileImageUrl ? "Change picture" : "Upload picture"}
					</AppDropdownMenuItem>
					{profileImageUrl && (
						<AppDropdownMenuItem
							icon={Trash2}
							tone="danger"
							onClick={handleDeletePicture}
							disabled={isUploading}
						>
							Remove picture
						</AppDropdownMenuItem>
					)}
				</AppDropdownMenuContent>
			</DropdownMenu>

			<input
				ref={fileInputRef}
				type="file"
				accept="image/*"
				onChange={handleFileChange}
				className="hidden"
			/>
		</div>
	);
};

export default ProfilePicture;
