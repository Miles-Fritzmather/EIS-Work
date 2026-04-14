import { useActiveTable } from "../providers/activeTable";
import Analytics from "./Analytics";
import DataTableView from "./DataTable";

const MainPage = () => {
	const { tableView } = useActiveTable();

	return (
		<main className="flex-1 overflow-hidden bg-white">
			{tableView === "table" ? <DataTableView /> : <Analytics />}
		</main>
	);
};

export default MainPage;
