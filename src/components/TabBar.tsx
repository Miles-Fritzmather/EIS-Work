import {
	closestCenter,
	DndContext,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
	type DragEndEvent,
} from "@dnd-kit/core";
import {
	arrayMove,
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Plus, Settings2Icon, X } from "lucide-react";
import { useMemo, useRef, type CSSProperties } from "react";
import { useActiveTable } from "../providers/activeTable";
import { useLiveDatabase } from "../providers/database";
import { usePreferences } from "../providers/preferences";
import type { DataTable, TableId } from "../utils/sqlTypes";
import Chip from "./Chip";

/** Visible tab ids: default DB order, or user override by stable table name. */
function resolveVisibleTabOrder(
	stableTables: DataTable[],
	hiddenTableNames: string[],
	overrideTableNames: string[] | null,
): TableId[] {
	const visible = stableTables.filter(
		(t) => !hiddenTableNames.includes(t.name),
	);
	const defaultOrderIds = visible.map((t) => t.id);
	if (overrideTableNames === null) return defaultOrderIds;

	const nameSet = new Set(visible.map((t) => t.name));
	const nameToId = new Map(visible.map((t) => [t.name, t.id]));
	const fromOverride = overrideTableNames
		.filter((n) => nameSet.has(n))
		.map((n) => nameToId.get(n)!);
	const missing = defaultOrderIds.filter((id) => !fromOverride.includes(id));
	return [...fromOverride, ...missing];
}

type SortableTabProps = {
	table: DataTable;
	isActive: boolean;
	showTableSettings: boolean;
	toggleTableSettings: () => void;
	settingsBtnRef: React.RefObject<HTMLSpanElement>;
	onSelect: () => void;
	onClose: (
		e: React.MouseEvent<HTMLSpanElement> | React.KeyboardEvent<HTMLSpanElement>,
	) => void;
};

function SortableTab({
	table,
	isActive,
	showTableSettings,
	toggleTableSettings,
	settingsBtnRef,
	onSelect,
	onClose,
}: SortableTabProps) {
	const { attributes, isDragging, listeners, setNodeRef, transform } =
		useSortable({ id: table.id });

	if (transform) {
		transform.y = 0;
	}

	const style: CSSProperties = {
		transform: CSS.Translate.toString(transform),
		transition: isDragging ? undefined : "transform 200ms ease",
		opacity: isDragging ? 0.85 : 1,
		zIndex: isDragging ? 20 : undefined,
		position: "relative",
	};

	return (
		<button
			ref={setNodeRef}
			style={style}
			type="button"
			onClick={onSelect}
			{...listeners}
			{...attributes}
			className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg text-xs font-medium whitespace-nowrap touch-none cursor-grab active:cursor-grabbing ${
				isActive
					? "bg-slate-800 text-slate-100 font-bold"
					: "bg-slate-700 text-slate-300 hover:bg-slate-600 hover:text-slate-100"
			}`}
		>
			<span className="truncate" style={{ fontSize: "13px" }}>
				{table.name}
			</span>
			<span className={isActive ? "text-slate-500" : "text-slate-500"}>
				({table.rows.length.toLocaleString()})
			</span>

			{isActive && (
				<span
					ref={settingsBtnRef}
					role="button"
					tabIndex={0}
					title="Table settings"
					onClick={(e) => {
						e.stopPropagation();
						toggleTableSettings();
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.stopPropagation();
							toggleTableSettings();
						}
					}}
					className={`p-0.5 rounded ${
						showTableSettings
							? "bg-blue-500/30 text-blue-300"
							: "text-slate-500 hover:bg-slate-700 hover:text-slate-300"
					}`}
				>
					<Settings2Icon size={12} />
				</span>
			)}

			<span
				role="button"
				tabIndex={0}
				onClick={(e) => onClose(e)}
				onKeyDown={(e) => {
					if (e.key === "Enter") onClose(e);
				}}
				className={`p-0.5 rounded hover:bg-red-500/20 hover:text-red-400 ${
					isActive ? "text-slate-500" : "text-slate-500"
				}`}
			>
				<X size={11} />
			</span>
		</button>
	);
}

export default function TabBar() {
	const { stableTables, tables } = useLiveDatabase();
	const {
		activeTableId,
		changeActiveTable,
		showTableSettings,
		toggleTableSettings,
		closeTableSettings,
	} = useActiveTable();
	const {
		closedTableNames,
		setClosedTableNames,
		tabOrderByTableName,
		setTabOrderByTableName,
	} = usePreferences();
	const settingsBtnRef = useRef<HTMLSpanElement>(null);

	const orderedVisibleIds = useMemo(
		() =>
			resolveVisibleTabOrder(
				stableTables,
				closedTableNames,
				tabOrderByTableName,
			),
		[stableTables, closedTableNames, tabOrderByTableName],
	);

	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event;
		if (!over || active.id === over.id) return;

		const order = resolveVisibleTabOrder(
			stableTables,
			closedTableNames,
			tabOrderByTableName,
		);
		const oldIdx = order.indexOf(active.id as TableId);
		const newIdx = order.indexOf(over.id as TableId);
		if (oldIdx < 0 || newIdx < 0) return;
		const newOrderIds = arrayMove(order, oldIdx, newIdx);
		const idToName = new Map(stableTables.map((t) => [t.id, t.name]));
		void setTabOrderByTableName(newOrderIds.map((id) => idToName.get(id)!));
	}

	// Close panel on tab switch
	const prevActiveTableId = useRef(activeTableId);
	if (prevActiveTableId.current !== activeTableId) {
		prevActiveTableId.current = activeTableId;
		closeTableSettings();
	}

	function handleCloseTable(
		e: React.MouseEvent<HTMLSpanElement> | React.KeyboardEvent<HTMLSpanElement>,
		tableId: TableId,
	) {
		e.stopPropagation();
		const table = tables[tableId];
		if (!table) return;

		const nextHidden = [...closedTableNames, table.name];
		void setClosedTableNames(nextHidden);

		if (activeTableId === tableId) {
			const nextOrder = resolveVisibleTabOrder(
				stableTables,
				nextHidden,
				tabOrderByTableName,
			);
			changeActiveTable(nextOrder[0] ?? stableTables[0]?.id ?? tableId);
		}
	}

	function handleAddBack() {
		if (closedTableNames.length === 0) return;
		const nameToRestore = closedTableNames[closedTableNames.length - 1];
		const restored = stableTables.find((t) => t.name === nameToRestore);
		const nextHidden = closedTableNames.slice(0, -1);

		void setClosedTableNames(nextHidden);

		if (restored) {
			const base = resolveVisibleTabOrder(
				stableTables,
				nextHidden,
				tabOrderByTableName,
			);
			const idToName = new Map(stableTables.map((t) => [t.id, t.name]));
			const baseNames = base.map((id) => idToName.get(id)!);
			const without = baseNames.filter((n) => n !== restored.name);
			void setTabOrderByTableName([...without, restored.name]);
		}
	}

	return (
		<div className="flex items-center overflow-x-auto px-2 pt-2 gap-1">
			<DndContext
				sensors={sensors}
				collisionDetection={closestCenter}
				onDragEnd={handleDragEnd}
			>
				<SortableContext
					items={orderedVisibleIds}
					strategy={horizontalListSortingStrategy}
				>
					{orderedVisibleIds.map((id) => {
						const table = tables[id];
						if (!table) return null;
						const isActive = table.id === activeTableId;
						return (
							<SortableTab
								key={table.id}
								table={table}
								isActive={isActive}
								showTableSettings={showTableSettings}
								toggleTableSettings={toggleTableSettings}
								settingsBtnRef={settingsBtnRef}
								onSelect={() => changeActiveTable(table.id)}
								onClose={(ev) => handleCloseTable(ev, table.id)}
							/>
						);
					})}
				</SortableContext>
			</DndContext>
			{closedTableNames.length > 0 && (
				<Chip>
					<button
						type="button"
						className="w-fit flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-700 overflow-hidden whitespace-nowrap text-ellipsis"
						onClick={handleAddBack}
					>
						<Plus size={13} />
						Add back "{closedTableNames[closedTableNames.length - 1]}" table
					</button>
				</Chip>
			)}
		</div>
	);
}
