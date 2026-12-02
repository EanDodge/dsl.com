import { useState, useEffect } from "react"
import { doc, getDoc, getDocs, collection } from "firebase/firestore"
import { db } from "../firebase"
import { useParams, Link } from "react-router-dom"
import { useAuth } from "../context/AuthContext"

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

const fmtDate = (dateStr) => {
    if (!dateStr) return "—";
    const [y, m, d] = dateStr.split("-");
    return `${m}-${d}-${y}`;
};

export default function PlayerProfile() {
    const { leagueId, playerId } = useParams();
    const { currentUser } = useAuth();

    const [player, setPlayer] = useState(null);
    const [gameStats, setGameStats] = useState([]);
    const [loading, setLoading] = useState(true);
    const [bio,setBio] = useState("");

    const isOwnProfile = currentUser?.uid === playerId;

    useEffect(() =>{
        const fetchProfile = async () =>{
            const userSnap = await getDoc(doc(db, "users", playerId));
            if(userSnap.exists()){
                setBio(userSnap.data().bio);
            }
            else{
                    return;
                }
        }
        if (playerId) fetchProfile();
    }, [playerId]);
    useEffect(() => {
        const fetchData = async () => {
            try {
                // 1. Fetch player document
                const playerSnap = await getDoc(
                    doc(db, "leagues", leagueId, "players", playerId)
                );
                if (!playerSnap.exists()) {
                    setLoading(false);
                    return;
                }
                setPlayer({ uid: playerSnap.id, ...playerSnap.data() });

                // 2. Fetch all games and collect this player's stats
                const gamesSnap = await getDocs(
                    collection(db, "leagues", leagueId, "games")
                );

                const stats = [];
                gamesSnap.docs.forEach(gameDoc => {
                    const game = gameDoc.data();
                    const attended = game.attendance?.[playerId] === "attending";
                    if (!attended) return;

                    const s = game.playerStats?.[playerId];
                    stats.push({
                        gameId: gameDoc.id,
                        status: game.status,
                        date: game.date,
                        location: game.location?.name || "—",
                        attended: true,
                        statPoints: s ? calcStatPoints(s) : 0,
                        ...(s || {
                            passingTDs: 0, rushingTDs: 0, receivingTDs: 0,
                            defensiveTDs: 0, defensiveTurnovers: 0,
                            offensiveTurnovers: 0, mvp: false
                        })
                    });
                });

                stats.sort((a, b) => new Date(a.date) - new Date(b.date));                
                setGameStats(stats.filter((a) => a.status == "Completed"));
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [leagueId, playerId]);

    if (loading) return (
        <div className="flex items-center justify-center h-64">
            <p className="text-gray-500">Loading Profile...</p>
        </div>
    );

    if (!player) return (
        <div className="pt-20 pb-8 px-4 max-w-3xl mx-auto">
            <p className="text-gray-500">Player not found.</p>
            <Link to={`/league/${leagueId}/stats`}
                className="text-orange-600 hover:underline text-sm mt-2 block">
                ← Go to Stats
            </Link>
        </div>
    );

    // ── Career totals ─────────────────────────────────────────────────────────
    const totals = gameStats.reduce((acc, g) => ({
        passingTDs:          acc.passingTDs + (g.passingTDs || 0),
        rushingTDs:          acc.rushingTDs + (g.rushingTDs || 0),
        receivingTDs:        acc.receivingTDs + (g.receivingTDs || 0),
        defensiveTDs:        acc.defensiveTDs + (g.defensiveTDs || 0),
        defensiveTurnovers:  acc.defensiveTurnovers + (g.defensiveTurnovers || 0),
        offensiveTurnovers:  acc.offensiveTurnovers + (g.offensiveTurnovers || 0),
        mvps:                acc.mvps + (g.mvp ? 1 : 0),
        statPoints:          acc.statPoints + (g.statPoints || 0),
    }), {
        passingTDs: 0, rushingTDs: 0, receivingTDs: 0,
        defensiveTDs: 0, defensiveTurnovers: 0, offensiveTurnovers: 0,
        mvps: 0, statPoints: 0
    });

    const totalTDs = totals.passingTDs + totals.rushingTDs +
                     totals.receivingTDs + totals.defensiveTDs;

    // ── Best game ─────────────────────────────────────────────────────────────
    const bestGame = gameStats.length > 0
        ? [...gameStats].sort((a, b) => b.statPoints - a.statPoints)[0]
        : null;

    const positions = [player.position1, player.position2, player.position3]
        .filter(Boolean);

    return (
        <div className="pt-20 pb-12 px-4 md:px-8 max-w-4xl mx-auto space-y-10">

            {/* Back link */}
            <Link to={`/league/${leagueId}/stats`}
                className="text-sm text-gray-500 hover:text-orange-600 transition-colors flex items-center gap-1">
                ← Back to League Stats
            </Link>

            {/* ── Player Header ── */}
            <div className="flex items-center gap-6">
                {/* Avatar */}
                <div className="w-20 h-20 rounded-full bg-orange-100 border-4 border-orange-200
                    flex items-center justify-center flex-shrink-0">
                    <span className="text-3xl font-black text-orange-600">
                        {player.displayName?.[0]?.toUpperCase() || "?"}
                    </span>
                </div>

                <div>
                    <div className="flex items-center gap-3 flex-wrap">
                        <h1 className="text-3xl font-bold text-gray-900">
                            {player.displayName}
                        </h1>
                        {isOwnProfile && (
                            <Link
                                to={`/league/${leagueId}/profile`}
                                className="text-xs bg-orange-100 text-orange-600 px-3 py-1
                                    rounded-full hover:bg-orange-200 transition-colors font-medium">
                                Edit Profile
                            </Link>
                        )}
                    </div>
                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                        {positions.length > 0 && (
                            <div className="flex gap-2">
                                {positions.map((pos, i) => (
                                    <span key={pos}
                                        className={`text-xs px-2 py-1 rounded font-semibold
                                            ${i === 0
                                                ? "bg-orange-500 text-white"
                                                : "bg-gray-100 text-gray-600"}`}>
                                        {pos}
                                    </span>
                                ))}
                            </div>
                        )}
                        <span className={`text-xs px-2 py-1 rounded font-medium
                            ${player.status === "active"
                                ? "bg-green-100 text-green-700"
                                : "bg-gray-100 text-gray-500"}`}>
                            {player.status || "active"}
                        </span>
                    </div>
                </div>

                {/* Overall badge */}
                <div className="ml-auto text-center flex-shrink-0">
                    <div className="w-16 h-16 rounded-xl bg-gray-900 flex items-center
                        justify-center shadow-lg">
                        <span className="text-2xl font-black text-white">
                            {player.overall || 60}
                        </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1 font-medium">OVR</p>
                </div>
            </div>
            
            {/* ── Post Bio  ── */ }
            {bio.length > 0 && (
                <section>
                    <h2 className="text-lg font-bold text-gray-900 mb-4">Bio</h2>
                    <p>{bio}</p>
                </section>
            )}
            {/* ── Career Summary Cards ── */}
            {gameStats.length > 0 && (
                <section>
                    <h2 className="text-lg font-bold text-gray-900 mb-4">Career Summary</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <StatCard label="Games Played" value={gameStats.length} />
                        <StatCard label="Stat Points" value={totals.statPoints} highlight />
                        <StatCard label="Total TDs" value={totalTDs} />
                        <StatCard label="MVP Awards" value={totals.mvps}
                            display={totals.mvps > 0 ? `${totals.mvps} ⭐` : "0"} />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 mt-3">
                        <MiniStat label="Pass TD" value={totals.passingTDs} />
                        <MiniStat label="Rush TD" value={totals.rushingTDs} />
                        <MiniStat label="Rec TD" value={totals.receivingTDs} />
                        <MiniStat label="Def TD" value={totals.defensiveTDs} />
                        <MiniStat label="Def TO" value={totals.defensiveTurnovers} />
                        <MiniStat label="Off TO" value={totals.offensiveTurnovers} negative />
                    </div>
                </section>
            )}

            {/* ── Best Game ── */}
            {bestGame && bestGame.statPoints > 0 && (
                <section>
                    <h2 className="text-lg font-bold text-gray-900 mb-3">Best Game</h2>
                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-5
                        flex items-center justify-between flex-wrap gap-4">
                        <div>
                            <p className="text-sm text-yellow-700 font-semibold mb-1">
                                ⭐ Career Best Performance
                            </p>
                            <p className="text-xl font-bold text-gray-900">
                                {fmtDate(bestGame.date)}
                            </p>
                            <p className="text-sm text-gray-500">{bestGame.location}</p>
                        </div>
                        <div className="text-right">
                            <p className="text-3xl font-black text-yellow-600">
                                {bestGame.statPoints}
                            </p>
                            <p className="text-xs text-gray-500">stat points</p>
                        </div>
                        <div className="w-full flex flex-wrap gap-3 text-sm text-gray-700">
                            {bestGame.passingTDs > 0 && <span>{bestGame.passingTDs} Pass TD</span>}
                            {bestGame.rushingTDs > 0 && <span>{bestGame.rushingTDs} Rush TD</span>}
                            {bestGame.receivingTDs > 0 && <span>{bestGame.receivingTDs} Rec TD</span>}
                            {bestGame.defensiveTDs > 0 && <span>{bestGame.defensiveTDs} Def TD</span>}
                            {bestGame.defensiveTurnovers > 0 && <span>{bestGame.defensiveTurnovers} Def TO</span>}
                            {bestGame.mvp && <span className="text-yellow-600 font-semibold">⭐ MVP</span>}
                        </div>
                    </div>
                </section>
            )}

            {/* ── Game by Game Stats Table ── */}
            <section>
                <h2 className="text-lg font-bold text-gray-900 mb-4">Game Log</h2>
                {gameStats.length === 0 ? (
                    <p className="text-gray-500 text-sm italic">
                        No games attended yet.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-gray-50 text-xs text-gray-500
                                uppercase tracking-wider">
                                <tr>
                                    <th className="px-4 py-3 font-medium">Date</th>
                                    <th className="px-4 py-3 font-medium text-center">Pts</th>
                                    <th className="px-4 py-3 font-medium text-center">Pass TD</th>
                                    <th className="px-4 py-3 font-medium text-center">Rush TD</th>
                                    <th className="px-4 py-3 font-medium text-center">Rec TD</th>
                                    <th className="px-4 py-3 font-medium text-center">Def TD</th>
                                    <th className="px-4 py-3 font-medium text-center">Def TO</th>
                                    <th className="px-4 py-3 font-medium text-center">Off TO</th>
                                    <th className="px-4 py-3 font-medium text-center">MVP</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {gameStats.map((g, i) => (
                                    <tr key={g.gameId}
                                        className={`hover:bg-orange-50 transition-colors
                                            ${g.gameId === bestGame?.gameId
                                                ? "bg-yellow-50"
                                                : i % 2 === 0 ? "bg-white" : "bg-gray-50"}`}>
                                        <td className="px-4 py-3 font-medium text-gray-900
                                            whitespace-nowrap">
                                            {fmtDate(g.date)}
                                            {g.gameId === bestGame?.gameId && (
                                                <span className="ml-2 text-xs text-yellow-600">
                                                    ⭐ best
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-center font-semibold
                                            text-gray-900">{g.statPoints}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.passingTDs || 0}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.rushingTDs || 0}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.receivingTDs || 0}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.defensiveTDs || 0}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.defensiveTurnovers || 0}</td>
                                        <td className="px-4 py-3 text-center text-gray-700">
                                            {g.offensiveTurnovers || 0}</td>
                                        <td className="px-4 py-3 text-center">
                                            {g.mvp
                                                ? <span className="text-yellow-500 font-bold">★</span>
                                                : <span className="text-gray-200">—</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            {/* Career totals row */}
                            <tfoot className="bg-gray-100 font-semibold text-gray-900
                                border-t-2 border-gray-300">
                                <tr>
                                    <td className="px-4 py-3">Career Total</td>
                                    <td className="px-4 py-3 text-center">{totals.statPoints}</td>
                                    <td className="px-4 py-3 text-center">{totals.passingTDs}</td>
                                    <td className="px-4 py-3 text-center">{totals.rushingTDs}</td>
                                    <td className="px-4 py-3 text-center">{totals.receivingTDs}</td>
                                    <td className="px-4 py-3 text-center">{totals.defensiveTDs}</td>
                                    <td className="px-4 py-3 text-center">{totals.defensiveTurnovers}</td>
                                    <td className="px-4 py-3 text-center">{totals.offensiveTurnovers}</td>
                                    <td className="px-4 py-3 text-center">
                                        {totals.mvps > 0
                                            ? <span className="text-yellow-500">{totals.mvps} ★</span>
                                            : "—"}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

// ── Small reusable stat display components ────────────────────────────────────
function StatCard({ label, value, display, highlight }) {
    return (
        <div className={`rounded-lg border p-4 text-center
            ${highlight
                ? "bg-orange-50 border-orange-200"
                : "bg-white border-gray-200"}`}>
            <p className={`text-2xl font-black
                ${highlight ? "text-orange-600" : "text-gray-900"}`}>
                {display ?? value}
            </p>
            <p className="text-xs text-gray-500 mt-1 font-medium">{label}</p>
        </div>
    );
}

function MiniStat({ label, value, negative }) {
    return (
        <div className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-center">
            <p className={`text-lg font-bold
                ${negative && value > 0 ? "text-red-500" : "text-gray-900"}`}>
                {value}
            </p>
            <p className="text-xs text-gray-400 font-medium">{label}</p>
        </div>
    );
}