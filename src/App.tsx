import MainPage from "./components/MainPage";
import Navbar from "./components/Navbar";
import Settings from "./components/Settings";
import TabBar from "./components/TabBar";
import { ActiveTableProvider } from "./providers/activeTable";
import { LiveDatabaseProvider } from "./providers/database";

export default function App() {
	return (
		<LiveDatabaseProvider stableTableOrder={["master", "users", "posts"]}>
			<ActiveTableProvider defaultTableByName="master">
				<div className="flex flex-col h-screen overflow-hidden bg-slate-100">
					<div className="flex flex-col bg-slate-900 text-white">
						<Navbar />

						<TabBar />
						<Settings />
					</div>

					<MainPage />
				</div>
			</ActiveTableProvider>
		</LiveDatabaseProvider>
	);
}
