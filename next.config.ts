import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	compress: true,
	poweredByHeader: false, // Remove X-Powered-By header for security
	transpilePackages: ["currency-code-to-country-flag"],
	// Source maps cost extra RAM during `next build`. Keep them off so the
	// Hobby 8 GB machine can finish this large app.
	productionBrowserSourceMaps: false,
	enablePrerenderSourceMaps: false,

	// TypeScript configuration
	typescript: {
		ignoreBuildErrors: true,
	},

	// Compiler options
	compiler: {
		removeConsole:
			process.env.NODE_ENV === "production"
				? {
						exclude: ["error", "warn"],
					}
				: false,
	},

	// pdf-parse ships pdf.js 1.10 and loads it with a dynamic require; bundling it
	// corrupts parsing on Vercel ("bad XRef entry"), so load it from node_modules.
	// Next traces its files itself; don't add an outputFileTracingIncludes glob through
	// the pnpm symlink (Vercel rejects functions containing symlinked directories).
	serverExternalPackages: [
		"ioredis",
		"@adobe/pdfservices-node-sdk",
		"pdf-parse-debugging-disabled",
	],
	// Keep Remotion/AE side projects, local dumps, and Blob-hosted media out of
	// serverless function file tracing (variable fs walks can otherwise pull dirs in).
	outputFileTracingExcludes: {
		"*": [
			"./brew-bros/**",
			"./caalm-demo-video/**",
			"./graft/**",
			"./document/**",
			"./public/assets/video/**",
			"./public/assets/demo/tour/**",
			"./public/assets/demo/ae-mcp-setup/**",
			"./tests/**",
			"./test-results/**",
			"./playwright-report/**",
			"./coverage/**",
			"./scripts/**",
			"./.cursor/**",
			"./agent-transcripts/**",
		],
	},
	experimental: {
		serverActions: {
			bodySizeLimit: "100MB",
		},
		serverSourceMaps: false,
		cpus: 1, // One worker uses less peak memory on the 2-core Vercel builder.
		// Skip extracting source maps from every input file during production compile.
		turbopackInputSourceMaps: false,
		// The last green build uploaded a 4 GB Turbopack cache. Reloading that
		// cache on an 8 GB machine can push compile over the limit.
		turbopackFileSystemCacheForBuild: false,
	},
	// Enable Turbopack explicitly
	turbopack: {
		resolveAlias: {
			ioredis: {
				browser: "./src/lib/stubs/ioredis-client-stub.ts",
			},
		},
	},

	async redirects() {
		return [
			{
				source: "/dashboard/it/status",
				destination: "/dashboard/it/issuehistory",
				permanent: false,
			},
			{
				source: "/dashboard/it/status/:ticketId",
				destination: "/incident/:ticketId",
				permanent: false,
			},
			{
				source: "/nonprofit-roadmap",
				destination: "/dashboard/it/development/nonprofit-roadmap",
				permanent: false,
			},
			{
				source: "/dashboard/it/development/npo-roadmap",
				destination: "/dashboard/it/development/nonprofit-roadmap",
				permanent: false,
			},
			// Bare /content-creator was never a real page — [type] caught it.
			// Canonical creator workspace lives under /dashboard.
			{
				source: "/content-creator",
				destination: "/dashboard/content-creator",
				permanent: true,
			},
			{
				source: "/content-creator/:path*",
				destination: "/dashboard/content-creator",
				permanent: true,
			},
			{
				source: "/audit-lab/sessions",
				destination: "/audit-lab/simulations",
				permanent: true,
			},
			{
				source: "/audit-lab/sessions/:sessionId",
				destination: "/audit-lab/simulations/:sessionId",
				permanent: true,
			},
		];
	},
	// Improve development caching for faster reloads
	...(process.env.NODE_ENV === "development" && {
		onDemandEntries: {
			maxInactiveAge: 60 * 1000, // Increase from 25s to 60s
			pagesBufferLength: 5, // Increase from 2 to 5
		},
	}),

	// Note: 'output: standalone' removed - not needed for Vercel deployment
	// Vercel handles build optimization automatically and doesn't use standalone output
	// Standalone output is only for Docker/Kubernetes container deployments

	// Optimize production builds
	// Note: swcMinify is now default in Next.js 16, removed deprecated option
	images: {
		formats: ["image/avif", "image/webp"],
		remotePatterns: [
			{
				protocol: "https",
				hostname: "cloud.appwrite.io",
			},
			{
				protocol: "https",
				hostname: "nyc.cloud.appwrite.io",
			},
			{
				protocol: "https",
				hostname: "api.qrserver.com",
			},
		],
	},
	async headers() {
		return [
			// Service worker — always revalidate so push handler updates propagate
			{
				source: "/sw.js",
				headers: [
					{
						key: "Cache-Control",
						value: "no-cache, no-store, must-revalidate",
					},
					{
						key: "Service-Worker-Allowed",
						value: "/",
					},
				],
			},
			// Spline scenes are binary. Without nosniff, Chrome treats them as JSON
			// and shows its Pretty-print viewer if anything embeds the raw file.
			{
				source: "/scene.splinecode",
				headers: [
					{
						key: "Content-Type",
						value: "application/octet-stream",
					},
					{
						key: "X-Content-Type-Options",
						value: "nosniff",
					},
				],
			},
			// Static assets - cache aggressively in production, disable in dev
			{
				source: "/:all*(js|css|svg|png|jpg|jpeg|gif|webp|avif)",
				headers: [
					{
						key: "Cache-Control",
						value:
							process.env.NODE_ENV === "development"
								? "no-cache, no-store, must-revalidate"
								: "public, max-age=31536000, immutable",
					},
				],
			},
			// HTML/page routes - disable caching in development
			{
				source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
				headers: [
					{
						key: "Cache-Control",
						value:
							process.env.NODE_ENV === "development"
								? "no-cache, no-store, must-revalidate, max-age=0"
								: "public, max-age=0, must-revalidate",
					},
				],
			},
			// Analytics routes
			{
				source: "/analytics/:path*",
				headers: [
					{
						key: "Cache-Control",
						value: "no-cache, no-store, must-revalidate, max-age=0",
					},
					{
						key: "Pragma",
						value: "no-cache",
					},
					{
						key: "Expires",
						value: "0",
					},
					{
						key: "Last-Modified",
						value: new Date().toUTCString(),
					},
				],
			},
		];
	},
};

export default nextConfig;
