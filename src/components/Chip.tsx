import { forwardRef } from "react";
import { cn } from "../utils/general-types";

const Chip = forwardRef<
	HTMLDivElement,
	{
		children: React.ReactNode;
		textStyling?: boolean;
	} & React.HTMLAttributes<HTMLDivElement>
>(({ children, textStyling = false, className, ...props }, ref) => {
	if (textStyling) {
		return (
			<div
				className={cn(
					"flex items-center gap-1 bg-slate-800 rounded-full",
					className,
				)}
				ref={ref}
				{...props}
			>
				<span className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 px-3 py-1.5 font-medium">
					{children}
				</span>
			</div>
		);
	} else {
		return (
			<div
				className={cn(
					"flex items-center gap-1 bg-slate-800 rounded-full",
					className,
				)}
				ref={ref}
				{...props}
			>
				{children}
			</div>
		);
	}
});

export default Chip;
