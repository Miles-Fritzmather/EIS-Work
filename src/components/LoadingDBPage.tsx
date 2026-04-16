import { motion } from "framer-motion";

const LoadingDBPage = () => {
	return (
		<div className="min-h-screen bg-slate-950 flex items-center justify-center flex-col gap-16">
			<motion.span
				className="w-9 h-9 border-2 border-slate-700 border-t-slate-200 rounded-full animate-spin"
				initial={{ y: 50, opacity: 0 }}
				animate={{ y: 0, opacity: 1 }}
				transition={{
					duration: 0.4,
					type: "spring",
					stiffness: 300,
					damping: 20,
				}}
			/>
			<motion.span
				className="text-slate-500 animate-pulse"
				initial={{ y: 50, opacity: 0 }}
				animate={{ y: 0, opacity: 1 }}
				transition={{
					duration: 0.4,
					type: "spring",
					stiffness: 300,
					damping: 20,
					delay: 0.1,
				}}
			>
				Loading database{"\u2026"}
			</motion.span>
		</div>
	);
};

export default LoadingDBPage;
