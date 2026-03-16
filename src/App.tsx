import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';

// --- Constants & Types ---

const MAX_GRID_SIZE = 8;
const INITIAL_GRID_SIZE = 4;

type Cell = {
  r: number;
  c: number;
  colorId: number;
  hasCow: boolean;
  isHinted: boolean;
};

type GameState = {
  level: number;
  gridSize: number;
  grid: Cell[][];
  solution: { r: number; c: number }[];
  hintsLeft: number;
  status: 'playing' | 'success' | 'fail';
  message: string;
  showCoords: boolean;
  colorBlindMode: boolean;
};

const COLORS = [
  '#A8D5BA', // Green
  '#FFC0CB', // Pink
  '#D1B3E0', // Purple
  '#A2C2E8', // Blue
  '#F9E2AF', // Yellow
  '#E8D1F6', // Lavender
  '#D1F6E8', // Mint
  '#F6D1E8', // Rose
];

const COLOR_SYMBOLS = ['🍀', '🌸', '🍇', '💧', '☀️', '☁️', '🍃', '🎀'];

// --- Helper Functions ---

const generatePuzzle = (size: number): { grid: number[][]; solution: { r: number; c: number }[] } => {
  const solution: { r: number; c: number }[] = [];
  
  const findPlacement = (row: number): boolean => {
    if (row === size) return true;
    const cols = Array.from({ length: size }, (_, i) => i).sort(() => Math.random() - 0.5);
    for (const col of cols) {
      let valid = true;
      for (const pos of solution) {
        if (pos.c === col) { valid = false; break; }
        if (Math.abs(pos.r - row) <= 1 && Math.abs(pos.c - col) <= 1) { valid = false; break; }
      }
      if (valid) {
        solution.push({ r: row, c: col });
        if (findPlacement(row + 1)) return true;
        solution.pop();
      }
    }
    return false;
  };

  findPlacement(0);

  const grid = Array.from({ length: size }, () => Array(size).fill(-1));
  solution.forEach((pos, idx) => {
    grid[pos.r][pos.c] = idx;
  });

  const emptyCells: { r: number; c: number }[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === -1) emptyCells.push({ r, c });
    }
  }

  while (emptyCells.length > 0) {
    const idx = Math.floor(Math.random() * emptyCells.length);
    const { r, c } = emptyCells[idx];
    const neighbors = [
      { r: r - 1, c }, { r: r + 1, c }, { r, c: c - 1 }, { r, c: c + 1 }
    ].filter(n => n.r >= 0 && n.r < size && n.c >= 0 && n.c < size && grid[n.r][n.c] !== -1);

    if (neighbors.length > 0) {
      const neighbor = neighbors[Math.floor(Math.random() * neighbors.length)];
      grid[r][c] = grid[neighbor.r][neighbor.c];
      emptyCells.splice(idx, 1);
    } else {
      emptyCells.push(emptyCells.splice(idx, 1)[0]);
    }
  }

  return { grid, solution };
};

// --- Components ---

const DecorativeFrame = ({ children, className = "" }: { children: React.ReactNode, className?: string }) => (
  <div className={`relative ${className}`}>
    <div className="absolute inset-0 border-[6px] border-[#D4B483] rounded-xl pointer-events-none" style={{ borderStyle: 'double' }} />
    <div className="absolute -top-2 -left-2 w-6 h-6 border-t-4 border-l-4 border-[#8B5E3C] rounded-tl-lg" />
    <div className="absolute -top-2 -right-2 w-6 h-6 border-t-4 border-r-4 border-[#8B5E3C] rounded-tr-lg" />
    <div className="absolute -bottom-2 -left-2 w-6 h-6 border-b-4 border-l-4 border-[#8B5E3C] rounded-bl-lg" />
    <div className="absolute -bottom-2 -right-2 w-6 h-6 border-b-4 border-r-4 border-[#8B5E3C] rounded-br-lg" />
    {children}
  </div>
);

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const initLevel = useCallback((level: number) => {
    const size = Math.min(INITIAL_GRID_SIZE + level - 1, MAX_GRID_SIZE);
    const { grid: colorGrid, solution } = generatePuzzle(size);
    const initialGrid: Cell[][] = colorGrid.map((row, r) => 
      row.map((colorId, c) => ({ r, c, colorId, hasCow: false, isHinted: false }))
    );

    setGameState({
      level,
      gridSize: size,
      grid: initialGrid,
      solution,
      hintsLeft: 3,
      status: 'playing',
      message: '',
      showCoords: false,
      colorBlindMode: false
    });
  }, []);

  useEffect(() => { initLevel(1); }, [initLevel]);

  const toggleCow = (r: number, c: number) => {
    if (!gameState || gameState.status !== 'playing') return;
    const cell = gameState.grid[r][c];
    const newGrid = [...gameState.grid.map(row => [...row])];
    if (cell.hasCow) {
      newGrid[r][c].hasCow = false;
      setGameState({ ...gameState, grid: newGrid, message: '' });
    } else {
      const colorHasCow = newGrid.flat().some(item => item.colorId === cell.colorId && item.hasCow);
      if (colorHasCow) {
        setGameState({ ...gameState, message: `该颜色已标记牛` });
        return;
      }
      newGrid[r][c].hasCow = true;
      setGameState({ ...gameState, grid: newGrid, message: '' });
    }
  };

  const handleVerify = () => {
    if (!gameState) return;
    const cows = gameState.grid.flat().filter(c => c.hasCow);
    if (cows.length !== gameState.gridSize) {
      setGameState({ ...gameState, status: 'fail', message: `需要标记 ${gameState.gridSize} 头牛` });
      return;
    }
    const rows = new Set(), cols = new Set(), colors = new Set();
    let adjacencyError = false;
    for (let i = 0; i < cows.length; i++) {
      const c1 = cows[i];
      rows.add(c1.r); cols.add(c1.c); colors.add(c1.colorId);
      for (let j = i + 1; j < cows.length; j++) {
        const c2 = cows[j];
        if (Math.abs(c1.r - c2.r) <= 1 && Math.abs(c1.c - c2.c) <= 1) adjacencyError = true;
      }
    }
    if (rows.size === gameState.gridSize && cols.size === gameState.gridSize && colors.size === gameState.gridSize && !adjacencyError) {
      setGameState({ ...gameState, status: 'success', message: '🎉 佛系通关！' });
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      if (audioRef.current) audioRef.current.play();
    } else {
      setGameState({ ...gameState, status: 'fail', message: '验证错误，请检查规则' });
    }
  };

  const handleHint = () => {
    if (!gameState || gameState.hintsLeft <= 0 || gameState.status !== 'playing') return;
    const unhintedSolution = gameState.solution.filter(s => !gameState.grid[s.r][s.c].hasCow);
    if (unhintedSolution.length === 0) return;
    const randomHint = unhintedSolution[Math.floor(Math.random() * unhintedSolution.length)];
    const newGrid = [...gameState.grid.map(row => [...row])];
    newGrid[randomHint.r][randomHint.c].isHinted = true;
    newGrid[randomHint.r][randomHint.c].hasCow = true;
    setGameState({ ...gameState, grid: newGrid, hintsLeft: gameState.hintsLeft - 1 });
  };

  const handleRestart = () => {
    if (!gameState) return;
    const newGrid = gameState.grid.map(row => row.map(cell => ({ ...cell, hasCow: false, isHinted: false })));
    setGameState({ ...gameState, grid: newGrid, status: 'playing', message: '' });
  };

  if (!gameState) return null;

  return (
    <div className="min-h-screen flex flex-col items-center p-4 font-sans text-[#5D4037] relative overflow-hidden">
      {/* Main Background */}
      <div className="fixed inset-0 z-[-1]">
        <img 
          src="https://wxqun988.vxjuejin.com/zhaoniu/76abbf94-4fbc-4621-868a-545167cd2efa.png" 
          alt="Background" 
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      
      <audio ref={audioRef} src="https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3" />
      
      {/* Top Left Gear */}
      <div className="absolute top-6 left-6 w-12 h-12 flex items-center justify-center animate-spin-slow">
        <img 
          src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_4.png" 
          alt="Settings" 
          className="w-full h-full object-contain"
          referrerPolicy="no-referrer"
        />
      </div>

      {/* Header */}
      <div className="flex flex-col items-center mt-4 mb-4">
        <h1 className="text-3xl font-bold mb-2">第 {gameState.level} 关</h1>
        <div className="relative w-40 h-12 flex items-center justify-center">
          <img 
            src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_12.png" 
            alt="Heart BG" 
            className="absolute inset-0 w-full h-full object-contain"
            referrerPolicy="no-referrer"
          />
          <div className="relative z-10 flex items-center gap-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="w-6 h-6">
                <img 
                  src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_13.png" 
                  alt="Heart" 
                  className="w-full h-full object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Rules Image Panel */}
      <div className="w-full max-w-md mb-4 px-4">
        <img 
          src="https://wxqun988.vxjuejin.com/zhaoniu/11ec5d40-185f-46d9-9a75-0e4418d34332.png" 
          alt="Rules" 
          className="w-full h-auto object-contain drop-shadow-md"
          referrerPolicy="no-referrer"
        />
      </div>

      {/* Remaining Cow Badge */}
      <div className="relative w-48 h-12 flex items-center justify-center mb-6">
        <img 
          src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_12.png" 
          alt="Badge BG" 
          className="absolute inset-0 w-full h-full object-contain"
          referrerPolicy="no-referrer"
        />
        <div className="relative z-10 flex items-center gap-2 font-bold text-sm text-[#5D4037]">
          <span className="text-xl">🐮</span>
          <span>剩余小牛: {gameState.gridSize - gameState.grid.flat().filter(c => c.hasCow).length}</span>
        </div>
      </div>

      {/* Grid Container */}
      <div className="relative p-3 rounded-2xl shadow-2xl border-4 border-[#D4B483] overflow-hidden">
        {/* Grid Background Image */}
        <div className="absolute inset-0 z-0">
          <img 
            src="https://wxqun988.vxjuejin.com/zhaoniu/ed50a911-d621-4e36-8610-4cac58765a97.png" 
            alt="Grid Background" 
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
        
        <div 
          className="grid gap-1.5 relative z-10" 
          style={{ 
            gridTemplateColumns: `repeat(${gameState.gridSize}, 1fr)`,
            width: 'min(85vw, 380px)',
            height: 'min(85vw, 380px)'
          }}
        >
          {gameState.grid.map((row, r) => (
            row.map((cell, c) => (
              <motion.div
                key={`${r}-${c}`}
                whileTap={{ scale: 0.96 }}
                onClick={() => toggleCow(r, c)}
                className="relative rounded-xl cursor-pointer shadow-inner flex items-center justify-center overflow-hidden"
                style={{ backgroundColor: COLORS[cell.colorId % COLORS.length] }}
              >
                {/* Empty cell background image */}
                {!cell.hasCow && (
                  <div className="absolute inset-0 p-1 opacity-40">
                    <img 
                      src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_1.png" 
                      alt="Empty" 
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
                {gameState.colorBlindMode && !cell.hasCow && (
                  <span className="opacity-30 text-lg">{COLOR_SYMBOLS[cell.colorId % COLOR_SYMBOLS.length]}</span>
                )}
                {gameState.showCoords && (
                  <span className="absolute top-1 left-1 text-[10px] opacity-40 font-mono">({r},{c})</span>
                )}
                <AnimatePresence>
                  {cell.hasCow && (
                    <motion.div
                      initial={{ scale: 0, y: 20 }}
                      animate={{ scale: 1, y: 0 }}
                      exit={{ scale: 0, y: 20 }}
                      className="w-full h-full p-2 select-none drop-shadow-md"
                    >
                      <img 
                        src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_10.png" 
                        alt="Cow" 
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
                {gameState.status === 'fail' && cell.hasCow && (
                  <motion.div 
                    animate={{ opacity: [0, 0.4, 0] }}
                    transition={{ repeat: 3, duration: 0.3 }}
                    className="absolute inset-0 bg-red-600"
                  />
                )}
              </motion.div>
            ))
          ))}
        </div>
      </div>

      {/* Message Area */}
      <div className="h-10 mt-4 text-center">
        <p className={`text-lg font-bold ${gameState.status === 'fail' ? 'text-red-600' : 'text-emerald-700'}`}>
          {gameState.message}
        </p>
      </div>

      {/* Bottom Controls Area */}
      <div className="w-full max-w-md mt-4 relative pb-4 px-2">
        {/* Colorblind Toggle (Directly above Coordinates) */}
        <div className="absolute right-2 bottom-[72px]">
          <button 
            onClick={() => setGameState({ ...gameState, colorBlindMode: !gameState.colorBlindMode })}
            className="active:scale-95 transition-transform"
          >
            <div className="w-20 h-10 flex items-center justify-center overflow-hidden">
              <img 
                src={gameState.colorBlindMode ? "https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_3.png" : "https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_2.png"} 
                alt="Colorblind Mode" 
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          </button>
        </div>

        <div className="flex items-end justify-between gap-2">
          {/* Clear Button */}
          <button onClick={handleRestart} className="active:scale-95 transition-transform">
            <div className="w-20 h-16 flex items-center justify-center overflow-hidden">
              <img 
                src="https://wxqun988.vxjuejin.com/zhaoniu/1f38e5700.png" 
                alt="Clear" 
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          </button>

          {/* Level/Lock Button (Acts as verify/next) */}
          <div className="flex-1 flex justify-center gap-4">
            <button 
              onClick={gameState.status === 'success' ? () => initLevel(gameState.level + 1) : handleVerify}
              className="w-16 h-20 relative active:scale-95 transition-transform overflow-hidden"
            >
              <img 
                src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_6.png" 
                alt="Level BG" 
                className="absolute inset-0 w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
              <div className="relative z-10 w-full h-full flex items-center justify-center">
                <span className="text-2xl drop-shadow-md">{gameState.status === 'success' ? '🔓' : '🔒'}</span>
              </div>
            </button>

            {/* Hint Button */}
            <button 
              onClick={handleHint} 
              disabled={gameState.hintsLeft <= 0} 
              className="w-16 h-20 relative active:scale-95 transition-transform disabled:opacity-50"
            >
              <div className="w-full h-full relative">
                <img 
                  src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_8.png" 
                  alt="Hint" 
                  className="w-full h-full object-contain"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute top-0 right-0 bg-orange-500 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold border border-white shadow-sm">
                  {gameState.hintsLeft}
                </div>
              </div>
            </button>
          </div>

          {/* Coordinates Button */}
          <button 
            onClick={() => setGameState({ ...gameState, showCoords: !gameState.showCoords })}
            className="active:scale-95 transition-transform"
          >
            <div className="w-20 h-16 flex items-center justify-center overflow-hidden">
              <img 
                src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_7.png" 
                alt="Coordinates" 
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          </button>
        </div>
      </div>

      {/* Success/Failure Overlay */}
      <AnimatePresence>
        {(gameState.status === 'success' || gameState.status === 'fail') && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={gameState.status === 'success' ? () => initLevel(gameState.level + 1) : handleRestart}
          >
            <motion.div 
              initial={{ scale: 0.5, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              className="relative w-full max-w-xs flex flex-col items-center justify-center gap-2"
            >
              {gameState.status === 'success' ? (
                <div className="flex flex-col items-center gap-4">
                  {/* Top Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_17.png" 
                    alt="Success Top"
                    className="w-40 object-contain drop-shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                  {/* Middle Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_16.png" 
                    alt="Success Middle"
                    className="w-64 object-contain drop-shadow-xl"
                    referrerPolicy="no-referrer"
                  />
                  {/* Bottom Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_9.png" 
                    alt="Success Bottom"
                    className="w-48 object-contain drop-shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  {/* Top Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_15.png" 
                    alt="Fail Top"
                    className="w-40 object-contain drop-shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                  {/* Middle Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_14.png" 
                    alt="Fail Middle"
                    className="w-64 object-contain drop-shadow-xl"
                    referrerPolicy="no-referrer"
                  />
                  {/* Bottom Image */}
                  <img 
                    src="https://wxqun988.vxjuejin.com/zhaoniu/%E7%B4%A0%E6%9D%90_11.png" 
                    alt="Fail Bottom"
                    className="w-48 object-contain drop-shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <p className="mt-6 text-white font-bold text-lg animate-bounce">
                点击屏幕继续
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        @keyframes spin-slow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .animate-spin-slow {
          animation: spin-slow 10s linear infinite;
        }
        body {
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
      `}</style>
    </div>
  );
}
