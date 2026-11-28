import { useEffect, useState } from "react";
import { collection, getDocs, doc, updateDoc, arrayRemove, deleteDoc, deleteField } from "firebase/firestore";
import { db } from "../firebase";
import { useParams, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ConfirmDialog from "../components/ConfirmDialog";

import { getDoc } from "firebase/firestore";

export default function Roster() {
  const { leagueId } = useParams();
  const { loading, currentUser } = useAuth();
  const [players, setPlayers] = useState([]);
  const [menuOpen, setMenuOpen] = useState(null);
  const [confirmKick, setConfirmKick] = useState({ open: false, playerId: null, playerName: '' });
  const [isCommissioner, setIsCommissioner] = useState(false);

  useEffect(() => {
    const fetchPlayers = async () => {
      const snap = await getDocs(collection(db, "leagues", leagueId, "players"));
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.overall || 0) - (a.overall || 0));
      setPlayers(docs);
    };
    fetchPlayers();
  }, [leagueId]);

  useEffect(() => {
    const fetchLeague = async () => {
      const s = await getDoc(doc(db, 'leagues', leagueId));
      if (s.exists()) setIsCommissioner(s.data().commissionerId === currentUser?.uid);
    };
    fetchLeague();
  }, [leagueId, currentUser]);

  if (loading) return <div className="flex items-center justify-center h-screen"><p className="text-gray-500">Loading...</p></div>

  const handleRemove = async () => {
    const playerId = confirmKick.playerId;
    if (!playerId) return;
    try {
      // remove attendance from all games
      const gamesSnap = await getDocs(collection(db, 'leagues', leagueId, 'games'));
      await Promise.all(gamesSnap.docs.map(gameDoc =>
        updateDoc(doc(db, 'leagues', leagueId, 'games', gameDoc.id), {
          [`attendance.${playerId}`]: deleteField()
        }).catch(() => { })
      ));
    } catch (err) {
      // ignore for now
    }
    try {
      await updateDoc(doc(db, 'leagues', leagueId), { memberUids: arrayRemove(playerId) });
      await deleteDoc(doc(db, 'leagues', leagueId, 'players', playerId));
      await updateDoc(doc(db, 'users', playerId), { leagueIds: arrayRemove(leagueId) }).catch(() => { });
      setPlayers(prev => prev.filter(p => p.id !== playerId));
    } catch (error) {
      console.error(error);
    } finally {
      setConfirmKick({ open: false, playerId: null, playerName: '' });
    }
  };

  return (
    <div className="pt-20 pb-8 px-4 md:px-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">League Roster</h1>
          <p className="text-sm text-gray-500 mt-1">{players.length} players</p>
        </div>
      </div>

      {/* Header row */}
      <div className="hidden md:grid grid-cols-12 gap-4 px-4 pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-200 mb-2">
        <div className="col-span-1 text-center">#</div>
        <div className="col-span-5">Player</div>
        <div className="col-span-2 text-center">OVR</div>
        <div className="col-span-3 text-center">Positions</div>
        <div className="col-span-1"></div>
      </div>

      <div className="space-y-2">
        {players.map((player, index) => (
          <div
            key={player.id}
            className="relative group bg-white border border-gray-200 rounded-xl
                        hover:border-orange-300 hover:shadow-md transition-all duration-150"
          >
            <Link
              to={`/league/${leagueId}/player/${player.id}`}
              className="grid grid-cols-12 gap-4 items-center px-4 py-4"
            >
              {/* Rank */}
              <div className="col-span-1 text-center">
                <span className={`text-sm font-bold
                                ${index === 0 ? "text-yellow-500" :
                    index === 1 ? "text-gray-400" :
                      index === 2 ? "text-orange-400" :
                        "text-gray-300"}`}>
                  {index + 1}
                </span>
              </div>

              {/* Avatar + Name */}
              <div className="col-span-7 md:col-span-5 flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center
                                flex-shrink-0 font-bold text-white text-sm
                                ${player.id === currentUser?.uid
                    ? "bg-[#FF6B00]"
                    : "bg-gray-400"}`}>
                  {player.displayName?.[0]?.toUpperCase() || "?"}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 truncate">
                    {player.displayName}
                    {player.id === currentUser?.uid && (
                      <span className="ml-2 text-xs text-orange-500 font-normal">
                        (you)
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-gray-400 truncate md:hidden">
                    OVR {player.overall ?? 60}
                    {player.position1 && ` · ${player.position1}`}
                  </p>
                </div>
              </div>

              {/* Overall — hidden on mobile (shown inline above) */}
              <div className="hidden md:flex col-span-2 justify-center">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center
                                font-black text-sm shadow-sm
                                ${(player.overall || 60) >= 80 ? "bg-green-100 text-green-800" :
                    (player.overall || 60) >= 65 ? "bg-yellow-100 text-yellow-800" :
                      "bg-gray-100 text-gray-700"}`}>
                  {player.overall ?? 60}
                </div>
              </div>

              {/* Positions */}
              <div className="hidden md:flex col-span-3 justify-center gap-1 flex-wrap">
                {[player.position1, player.position2, player.position3]
                  .filter(Boolean)
                  .map((pos, i) => (
                    <span key={pos}
                      className={`text-xs px-2 py-0.5 rounded font-semibold
                                            ${i === 0
                          ? "bg-orange-100 text-orange-700"
                          : "bg-gray-100 text-gray-500"}`}>
                      {pos}
                    </span>
                  ))}
                {!player.position1 && (
                  <span className="text-xs text-gray-300 italic">—</span>
                )}
              </div>
            </Link>

            {/* Kebab menu — absolutely positioned, outside the Link */}
            <div
              className="absolute right-3 top-1/2 -translate-y-1/2"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenuOpen(menuOpen === player.id ? null : player.id);
                }}
                className="p-2 rounded-lg text-gray-400 hover:bg-gray-100
                                hover:text-gray-700 transition-colors opacity-0 group-hover:opacity-100
                                focus:opacity-100"
                aria-label={`Options for ${player.displayName}`}
              >
                ⋮
              </button>
              {menuOpen === player.id && (
                <div className="absolute right-0 mt-1 min-w-[200px] bg-white border
                                border-gray-200 rounded-lg shadow-lg z-10 overflow-hidden">
                  <Link
                    to={`/league/${leagueId}/player/${player.id}`}
                    className="flex items-center gap-2 px-4 py-2.5 text-sm
                                        hover:bg-gray-50 text-gray-700 transition-colors"
                  >
                    👤 View Profile
                  </Link>
                  {player.id === currentUser?.uid && (
                    <Link
                      to={`/league/${leagueId}/profile`}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm
                                            hover:bg-gray-50 text-gray-700 transition-colors"
                    >
                      ✏️ Edit My Profile
                    </Link>
                  )}
                  {isCommissioner && player.id !== currentUser?.uid && (
                    <>
                      <div className="border-t border-gray-100" />
                      <button
                        onClick={() => {
                          setConfirmKick({
                            open: true,
                            playerId: player.id,
                            playerName: player.displayName
                          });
                          setMenuOpen(null);
                        }}
                        className="flex items-center gap-2 px-4 py-2.5 text-sm
                                                hover:bg-red-50 text-red-600 transition-colors w-full text-left"
                      >
                        🚫 Remove from League
                      </button>
                    </>
                  )}
                  {!isCommissioner && player.id !== currentUser?.uid && (
                    <div className="px-4 py-2.5 text-xs text-gray-400 italic">
                      No actions available
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={confirmKick.open}
        title="Remove Player"
        message={`Are you sure you want to remove ${confirmKick.playerName} from the league?`}
        confirmLabel="Remove Player"
        cancelLabel="Cancel"
        danger
        onConfirm={handleRemove}
        onCancel={() => setConfirmKick({ open: false, playerId: null, playerName: '' })}
      />
    </div>
  );
}