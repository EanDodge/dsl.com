import { useState, useEffect } from "react"
import { collection, getDocs, doc, getDoc } from "firebase/firestore"
import { db } from "../firebase"
import { useParams, Link } from "react-router-dom"
import { useAuth } from "../context/AuthContext"

// ── Score calculators ─────────────────────────────────────────────────────────
function calcOffensiveScore(stats) {
    return (stats.passingTDs || 0) * 3 +
        (stats.rushingTDs || 0) * 3 +
        (stats.receivingTDs || 0) * 3 -
        (stats.offensiveTurnovers || 0) * 2;
}

function calcDefensiveScore(stats) {
    return (stats.defensiveTDs || 0) * 3 +
        (stats.defensiveTurnovers || 0) * 2;
}

function calcStatPoints(stats) {
    return calcOffensiveScore(stats) + calcDefensiveScore(stats) +
        (stats.mvp ? 5 : 0);
}

export default function LeagueStats() {
    const { leagueId } = useParams();
    const { currentUser } = useAuth();

    const [players, setPlayers] = useState([]);        // all player docs
    const [allGameStats, setAllGameStats] = useState([]); // { gameId, date, playerStats, attendance }
    const [recentGame, setRecentGame] = useState(null);  // most recent completed game
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchData = async () => {
            try {
                // 1. Fetch all player documents
                const playersSnap = await getDocs(
                    collection(db, "leagues", leagueId, "players")
                );
                const playerList = playersSnap.docs.map(d => ({
                    uid: d.id,
                    ...d.data()
                }));
                setPlayers(playerList);

                // 2. Fetch all games
                const gamesSnap = await getDocs(
                    collection(db, "leagues", leagueId, "games")
                );
                const games = gamesSnap.docs
                    .map(d => ({ gameId: d.id, ...d.data() }))
                    .filter(g => g.playerStats && Object.keys(g.playerStats).length > 0)
                    .sort((a, b) => new Date(a.date) - new Date(b.date));

                setAllGameStats(games);

                // 3. Most recent game with stats entered
                if (games.length > 0) {
                    setRecentGame(games[games.length - 1]);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [leagueId]);

    // ── Build cumulative stats per player ─────────────────────────────────────
    const playerCumulativeStats = players.map(player => {
        let totals = {
            passingTDs: 0, rushingTDs: 0, receivingTDs: 0,
            defensiveTDs: 0, defensiveTurnovers: 0, offensiveTurnovers: 0,
            mvps: 0, gamesPlayed: 0, statPoints: 0
        };

        allGameStats.forEach(game => {
            const attended = game.attendance?.[player.uid] === "attending";
            if (!attended) return;
            totals.gamesPlayed++;
            const s = game.playerStats?.[player.uid];
            if (!s) return;
            totals.passingTDs += s.passingTDs || 0;
            totals.rushingTDs += s.rushingTDs || 0;
            totals.receivingTDs += s.receivingTDs || 0;
            totals.defensiveTDs += s.defensiveTDs || 0;
            totals.defensiveTurnovers += s.defensiveTurnovers || 0;
            totals.offensiveTurnovers += s.offensiveTurnovers || 0;
            if (s.mvp) totals.mvps++;
            totals.statPoints += calcStatPoints(s);
        });

        return { ...player, ...totals };
    }).filter(p => p.gamesPlayed > 0)
        .sort((a, b) => b.statPoints - a.statPoints);

    // ── Top performers from most recent game ──────────────────────────────────
    const recentTopThree = recentGame
        ? Object.entries(recentGame.playerStats || {})
            .map(([uid, stats]) => {
                const player = players.find(p => p.uid === uid);
                return {
                    uid,
                    displayName: player?.displayName || "Unknown",
                    statPoints: calcStatPoints(stats),
                    stats
                };
            })
            .sort((a, b) => b.statPoints - a.statPoints)
            .slice(0, 3)
        : [];

    const offensivePOTG = recentGame
        ? Object.entries(recentGame.playerStats || {})
            .map(([uid, stats]) => ({
                uid,
                displayName: players.find(p => p.uid === uid)?.displayName || "Unknown",
                score: calcOffensiveScore(stats),
                stats
            }))
            .sort((a, b) => b.score - a.score)[0] || null
        : null;

    const defensivePOTG = recentGame
        ? Object.entries(recentGame.playerStats || {})
            .map(([uid, stats]) => ({
                uid,
                displayName: players.find(p => p.uid === uid)?.displayName || "Unknown",
                score: calcDefensiveScore(stats),
                stats
            }))
            .filter(p => p.score > 0)
            .sort((a, b) => b.score - a.score)[0] || null
        : null;

    // ── Leaderboard helpers ───────────────────────────────────────────────────
    const topBy = (field, n = 5) =>
        [...playerCumulativeStats]
            .sort((a, b) => b[field] - a[field])
            .slice(0, n);

    if (loading) return (
        <div className="flex items-center justify-center h-64">
            <p className="text-gray-500">Loading stats...</p>
        </div>
    );

    if (allGameStats.length === 0) return (
        <div className="pt-20 pb-8 px-4 md:px-8 max-w-4xl mx-auto">
            <h1 className="text-3xl font-bold text-gray-900 mb-4">League Stats</h1>
            <p className="text-gray-500">No game stats have been recorded yet.</p>
        </div>
    );

    // ── Format date ───────────────────────────────────────────────────────────
    const fmtDate = (dateStr) => {
        if (!dateStr) return "—";
        const [y, m, d] = dateStr.split("-");
        return `${m}-${d}-${y}`;
    };

    return (
        <div className="pt-20 pb-12 px-4 md:px-8 max-w-5xl mx-auto space-y-12">

            <h1 className="text-3xl font-bold text-gray-900">League Stats</h1>

            {/* ══════════════════════════════════════════════════════
                TOP PERFORMERS — MOST RECENT GAME
            ══════════════════════════════════════════════════════ */}
            {recentGame && (
                <section>
                    <div className="flex items-center gap-3 mb-4">
                        <h2 className="text-xl font-bold text-gray-900">Top Performers</h2>
                        <span className="text-sm text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
                            {fmtDate(recentGame.date)}
                        </span>
                    </div>

                    {/* Offensive + Defensive Player of the Game */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                        {/* Offensive POTG */}
                        <div className="bg-orange-50 border-l-4 border-orange-500 rounded-lg p-5">
                            <p className="text-xs font-semibold text-orange-600 uppercase tracking-wider mb-1">
                                ⚡ Offensive Player of the Game
                            </p>
                            {offensivePOTG ? (
                                <>
                                    <Link
                                        to={`/league/${leagueId}/player/${offensivePOTG.uid}`}
                                        className="text-xl font-bold text-gray-900 hover:text-orange-600 transition-colors"
                                    >
                                        {offensivePOTG.displayName}
                                    </Link>
                                    <p className="text-sm text-gray-600 mt-1">
                                        Offensive Score: <span className="font-semibold text-orange-600">{offensivePOTG.score}</span>
                                    </p>
                                    <p className="text-xs text-gray-500 mt-1">
                                        {offensivePOTG.stats.passingTDs > 0 && `${offensivePOTG.stats.passingTDs} Pass TD  `}
                                        {offensivePOTG.stats.rushingTDs > 0 && `${offensivePOTG.stats.rushingTDs} Rush TD  `}
                                        {offensivePOTG.stats.receivingTDs > 0 && `${offensivePOTG.stats.receivingTDs} Rec TD`}
                                    </p>
                                </>
                            ) : (
                                <p className="text-gray-500 text-sm">No offensive stats recorded</p>
                            )}
                        </div>

                        {/* Defensive POTG */}
                        <div className="bg-teal-50 border-l-4 border-teal-500 rounded-lg p-5">
                            <p className="text-xs font-semibold text-teal-600 uppercase tracking-wider mb-1">
                                🛡 Defensive Player of the Game
                            </p>
                            {defensivePOTG ? (
                                <>
                                    <Link
                                        to={`/league/${leagueId}/player/${defensivePOTG.uid}`}
                                        className="text-xl font-bold text-gray-900 hover:text-teal-600 transition-colors"
                                    >
                                        {defensivePOTG.displayName}
                                    </Link>
                                    <p className="text-sm text-gray-600 mt-1">
                                        Defensive Score: <span className="font-semibold text-teal-600">{defensivePOTG.score}</span>
                                    </p>
                                    <p className="text-xs text-gray-500 mt-1">
                                        {defensivePOTG.stats.defensiveTDs > 0 && `${defensivePOTG.stats.defensiveTDs} Def TD  `}
                                        {defensivePOTG.stats.defensiveTurnovers > 0 && `${defensivePOTG.stats.defensiveTurnovers} Def TO`}
                                    </p>
                                </>
                            ) : (
                                <p className="text-gray-500 text-sm">No defensive stats recorded</p>
                            )}
                        </div>
                    </div>

                    {/* Top 3 by stat points */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {recentTopThree.map((p, i) => (
                            <div key={p.uid}
                                className={`rounded-lg border p-4 relative overflow-hidden
                                    ${i === 0 ? "bg-yellow-50 border-yellow-300" :
                                        i === 1 ? "bg-gray-50 border-gray-300" :
                                            "bg-orange-50 border-orange-200"}`}>
                                <span className={`text-4xl font-black absolute top-2 right-3 opacity-10
                                    ${i === 0 ? "text-yellow-500" :
                                        i === 1 ? "text-gray-400" : "text-orange-400"}`}>
                                    #{i + 1}
                                </span>
                                <p className={`text-xs font-bold uppercase tracking-wider mb-1
                                    ${i === 0 ? "text-yellow-600" :
                                        i === 1 ? "text-gray-500" : "text-orange-500"}`}>
                                    {i === 0 ? "🥇 1st" : i === 1 ? "🥈 2nd" : "🥉 3rd"}
                                </p>
                                <Link
                                    to={`/league/${leagueId}/player/${p.uid}`}
                                    className="font-bold text-gray-900 hover:underline block truncate"
                                >
                                    {p.displayName}
                                </Link>
                                <p className="text-sm text-gray-600 mt-1">
                                    <span className="font-semibold">{p.statPoints}</span> pts
                                </p>
                                <p className="text-xs text-gray-400 mt-1">
                                    {p.stats.mvp && "⭐ MVP  "}
                                    {(p.stats.passingTDs + p.stats.rushingTDs + p.stats.receivingTDs + p.stats.defensiveTDs)} TD
                                </p>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* ══════════════════════════════════════════════════════
                SEASON LEADERBOARDS
            ══════════════════════════════════════════════════════ */}
            <section>
                <h2 className="text-xl font-bold text-gray-900 mb-4">Season Leaderboards</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                    {/* Stat Points */}
                    <LeaderboardCard
                        title="🏆 Stat Points"
                        players={topBy("statPoints")}
                        field="statPoints"
                        leagueId={leagueId}
                        suffix="pts"
                    />

                    {/* Touchdowns */}
                    <LeaderboardCard
                        title="🏈 Total Touchdowns"
                        players={playerCumulativeStats.map(p => ({
                            ...p,
                            totalTDs: p.passingTDs + p.rushingTDs + p.receivingTDs + p.defensiveTDs
                        })).sort((a, b) => b.totalTDs - a.totalTDs).slice(0, 5)}
                        field="totalTDs"
                        leagueId={leagueId}
                        suffix="TD"
                    />

                    {/* Passing TDs */}
                    <LeaderboardCard
                        title="💪 Passing TDs"
                        players={topBy("passingTDs")}
                        field="passingTDs"
                        leagueId={leagueId}
                        suffix="TD"
                    />

                    {/* Receiving TDs */}
                    <LeaderboardCard
                        title="🙌 Receiving TDs"
                        players={topBy("receivingTDs")}
                        field="receivingTDs"
                        leagueId={leagueId}
                        suffix="TD"
                    />

                    {/* Rushing TDs */}
                    <LeaderboardCard
                        title="💨 Rushing TDs"
                        players={topBy("rushingTDs")}
                        field="rushingTDs"
                        leagueId={leagueId}
                        suffix="TD"
                    />

                    {/* Defensive */}
                    <LeaderboardCard
                        title="🛡 Defensive TOs"
                        players={topBy("defensiveTurnovers")}
                        field="defensiveTurnovers"
                        leagueId={leagueId}
                        suffix="TO"
                    />

                    {/* MVPs */}
                    <LeaderboardCard
                        title="⭐ MVP Awards"
                        players={topBy("mvps")}
                        field="mvps"
                        leagueId={leagueId}
                        suffix="MVP"
                    />

                    {/* Games Played */}
                    <LeaderboardCard
                        title="📅 Games Played"
                        players={topBy("gamesPlayed")}
                        field="gamesPlayed"
                        leagueId={leagueId}
                        suffix="G"
                    />
                </div>
            </section>

            {/* ══════════════════════════════════════════════════════
                FULL SEASON STATS TABLE
            ══════════════════════════════════════════════════════ */}
            <section>
                <h2 className="text-xl font-bold text-gray-900 mb-4">Full Season Stats</h2>
                <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                            <tr>
                                <th className="px-4 py-3 font-medium">Player</th>
                                <th className="px-4 py-3 font-medium text-center">GP</th>
                                <th className="px-4 py-3 font-medium text-center">Pts</th>
                                <th className="px-4 py-3 font-medium text-center">Pass TD</th>
                                <th className="px-4 py-3 font-medium text-center">Rush TD</th>
                                <th className="px-4 py-3 font-medium text-center">Rec TD</th>
                                <th className="px-4 py-3 font-medium text-center">Def TD</th>
                                <th className="px-4 py-3 font-medium text-center">Def TO</th>
                                <th className="px-4 py-3 font-medium text-center">Off TO</th>
                                <th className="px-4 py-3 font-medium text-center">OVR</th>
                                <th className="px-4 py-3 font-medium text-center">MVP</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {playerCumulativeStats.map((p, i) => (
                                <tr key={p.uid}
                                    className={`hover:bg-gray-50 transition-colors
                                        ${p.uid === currentUser?.uid ? "bg-orange-50" :
                                            i % 2 === 0 ? "bg-white" : "bg-gray-50"}`}>
                                    <td className="px-4 py-3">
                                        <Link
                                            to={`/league/${leagueId}/player/${p.uid}`}
                                            className="font-medium text-gray-900 hover:text-orange-600 transition-colors flex items-center gap-2"
                                        >
                                            <span className="w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-xs flex items-center justify-center font-bold flex-shrink-0">
                                                {p.displayName?.[0]?.toUpperCase() || "?"}
                                            </span>
                                            {p.displayName}
                                            {p.uid === currentUser?.uid && (
                                                <span className="text-xs text-orange-500">(you)</span>
                                            )}
                                        </Link>
                                    </td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.gamesPlayed}</td>
                                    <td className="px-4 py-3 text-center font-semibold text-gray-900">{p.statPoints}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.passingTDs}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.rushingTDs}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.receivingTDs}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.defensiveTDs}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.defensiveTurnovers}</td>
                                    <td className="px-4 py-3 text-center text-gray-700">{p.offensiveTurnovers}</td>
                                    <td className="px-4 py-3 text-center">
                                        <span className="font-bold text-gray-900">{p.overall || 60}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        {p.mvps > 0
                                            ? <span className="text-yellow-500 font-bold">{p.mvps} ★</span>
                                            : <span className="text-gray-300">—</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

// ── Reusable leaderboard card ─────────────────────────────────────────────────
function LeaderboardCard({ title, players, field, leagueId, suffix }) {
    const filtered = players.filter(p => (p[field] || 0) > 0);
    if (filtered.length === 0) return null;

    return (
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
                <h3 className="font-semibold text-gray-900 text-sm">{title}</h3>
            </div>
            <ul className="divide-y divide-gray-100">
                {filtered.slice(0, 5).map((p, i) => (
                    <li key={p.uid} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                            <span className={`text-sm font-bold w-5 flex-shrink-0
                                ${i === 0 ? "text-yellow-500" :
                                    i === 1 ? "text-gray-400" :
                                        i === 2 ? "text-orange-400" : "text-gray-300"}`}>
                                {i + 1}
                            </span>
                            <Link
                                to={`/league/${leagueId}/player/${p.uid}`}
                                className="text-sm font-medium text-gray-900 hover:text-orange-600 transition-colors truncate"
                            >
                                {p.displayName}
                            </Link>
                        </div>
                        <span className="text-sm font-bold text-gray-900 flex-shrink-0 ml-2">
                            {p[field]} <span className="text-xs text-gray-400 font-normal">{suffix}</span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}