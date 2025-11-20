import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Upload,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Cpu,
  MemoryStick,
  Hash,
} from "lucide-react";

const TTPASMVisualizer = () => {
  const [csvData, setCsvData] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(100);
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  // Default demo data based on the user's snippet to show functionality before upload
  const demoData = `execute @,RAM read,RAM write,reg change,flags,line#,code,(read_addr),(read_val),(write_addr),(write_val),(D_now_hex)
0,,,,,1,nop,,,,,
1,,,,,2,"ldi d,0",,,,,
,*03==6C,,D=00,,,,3,6C,,,0
3,,,,,3,"ldi a,. 6 +",,,,,
,*05==EF,,A=09,,,,5,EF,,,
5,,,,,4,dec d,,,,,
,,,D=FF,,,,,,,,FF
6,,,,,5,"st  (d),a",,,,,
,,*FF=09,,,,,,,FF,9,
7,,,,,6,jmpi main,,,,,
38,,,,,70,"ldi b,main_lvs",,,,,
,*3A==9D,,B=01,,,,3A,9D,,,
3A,,,,,71,"  sub d,b",,,,,
,,,D=FE,"C=0,Z=0,S=1,O=0,L=1",,,,,,,FE
3B,,,,,72,"  ldi a,6",,,,,
,*3D==EF,,A=06,,,,3D,EF,,,
3D,,,,,73,  dec d,,,,,
,,,D=FD,,,,,,,,FD
3E,,,,,74,"  st  (d),a",,,,,
,,*FD=06,,,,,,,FD,6,`;

  // ---------------------------------------------------------------------------
  // PARSING LOGIC
  // ---------------------------------------------------------------------------

  const parseCSV = (text) => {
    const lines = text.split("\n").filter((l) => l.trim() !== "");
    const headers = lines[0].split(",");

    const parsedRows = [];

    // Helper to handle CSV quotes
    const splitCSV = (str) => {
      const result = [];
      let current = "";
      let inQuote = false;
      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (char === '"') {
          inQuote = !inQuote;
        } else if (char === "," && !inQuote) {
          result.push(current);
          current = "";
        } else {
          current += char;
        }
      }
      result.push(current);
      return result;
    };

    for (let i = 1; i < lines.length; i++) {
      const cols = splitCSV(lines[i]);
      if (cols.length < 5) continue;

      // Mapping based on user's specific CSV structure
      // 0: execute @ (PC)
      // 1: RAM read
      // 2: RAM write
      // 3: reg change (e.g., "D=FF")
      // 4: flags
      // 6: code
      // 9: write_addr
      // 10: write_val

      parsedRows.push({
        stepIndex: i,
        pc: cols[0]?.trim(),
        ramRead: cols[1]?.trim(),
        ramWrite: cols[2]?.trim(),
        regChange: cols[3]?.trim(),
        flags: cols[4]?.trim(),
        lineNum: cols[5]?.trim(),
        code: cols[6]?.replace(/"/g, "").trim(), // Remove quotes from code
        rawWriteAddr: cols[9]?.trim(),
        rawWriteVal: cols[10]?.trim(),
        rawD: cols[11]?.trim(),
      });
    }
    return parsedRows;
  };

  useEffect(() => {
    const data = parseCSV(demoData);
    setCsvData(data);
  }, []);

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target.result;
        const data = parseCSV(text);
        setCsvData(data);
        setCurrentStep(0);
        setIsPlaying(false);
      };
      reader.readAsText(file);
    }
  };

  // ---------------------------------------------------------------------------
  // STATE MACHINE
  // Reconstructs the full machine state (Registers + Memory) up to the current step
  // ---------------------------------------------------------------------------

  const machineState = useMemo(() => {
    if (!csvData.length) return null;

    // Initial State
    let registers = { A: "00", B: "00", C: "00", D: "00", PC: "00" }; // Hex strings
    let flags = { C: 0, Z: 0, S: 0, O: 0, L: 0 };
    let memory = {}; // address (hex) -> value (hex)

    // We will compute the state for the specific step requested
    // To do this efficiently, we replay from 0 to currentStep

    for (let i = 0; i <= currentStep; i++) {
      const row = csvData[i];

      // 1. Update PC if present
      if (row.pc) registers.PC = row.pc.padStart(2, "0");

      // 2. Update Registers from "reg change" column (Format: "D=FF" or "A=09")
      if (row.regChange) {
        const parts = row.regChange.split("=");
        if (parts.length === 2) {
          const reg = parts[0].trim().toUpperCase();
          const val = parts[1].trim();
          if (["A", "B", "C", "D"].includes(reg)) {
            registers[reg] = val;
          }
        }
      }

      // 3. Update Memory from write columns
      // The CSV has (write_addr) and (write_val) in specific columns
      if (row.rawWriteAddr && row.rawWriteVal) {
        const addr = row.rawWriteAddr.toUpperCase().padStart(2, "0");
        const val = row.rawWriteVal.toUpperCase().padStart(2, "0");
        memory[addr] = val;
      }
      // Fallback: check "RAM write" column for format "*FF=09"
      else if (row.ramWrite && row.ramWrite.includes("=")) {
        const clean = row.ramWrite.replace("*", "");
        const [addr, val] = clean.split("=");
        if (addr && val) {
          memory[addr.trim().padStart(2, "0")] = val.trim().padStart(2, "0");
        }
      }

      // 4. Update Flags
      if (row.flags) {
        // Format "C=0,Z=0,S=1..."
        const flagPairs = row.flags.replace(/"/g, "").split(",");
        flagPairs.forEach((pair) => {
          const [f, v] = pair.split("=");
          if (f && v) flags[f.trim()] = parseInt(v);
        });
      }
    }
	const registersDec = {}; 
	['A', 'B', 'C', 'D'].forEach(r => {
		// parseInt(value,16) converts hex to int
		registersDec[r] = parseInt(registers[r], 16); 
	});

    return { registers, registersDec, memory, flags, lastRow: csvData[currentStep] };
  }, [currentStep, csvData]);

  // ---------------------------------------------------------------------------
  // CONTROLS
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let interval;
    if (isPlaying && currentStep < csvData.length - 1) {
      interval = setInterval(() => {
        setCurrentStep((prev) => {
          if (prev >= csvData.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, playbackSpeed);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentStep, csvData.length, playbackSpeed]);

  const handleKeyDown = (e) => {
    if (e.key === "ArrowRight")
      setCurrentStep(Math.min(csvData.length - 1, currentStep + 1));
    if (e.key === "ArrowLeft") setCurrentStep(Math.max(0, currentStep - 1));
  };

  // ---------------------------------------------------------------------------
  // RENDER HELPERS
  // ---------------------------------------------------------------------------

  const getStackEntries = (memory, dReg) => {
    // Show memory around D register and the top of stack (assuming FF starts stack)
    // We'll collect all defined memory addresses, sort them, and try to visualize the stack
    const entries = [];
    const start = 0xff;
    const end = Math.max(0, parseInt(dReg, 16) - 4); // Show a bit below current SP

    for (let i = start; i >= end; i--) {
      const addrHex = i.toString(16).toUpperCase().padStart(2, "0");
      entries.push({
        addr: addrHex,
        val: memory[addrHex] || "00", // Default to 00 if untouched
        isSP: addrHex === dReg,
      });
    }
    return entries;
  };

  const stackView = machineState
    ? getStackEntries(machineState.memory, machineState.registers.D)
    : [];

  return (
    <div
      className="flex flex-col h-screen bg-slate-900 text-slate-200 font-mono overflow-hidden"
      onKeyDown={handleKeyDown}
      tabIndex="0"
    >
      {/* HEADER */}
      <div className="bg-slate-800 border-b border-slate-700 p-4 flex items-center justify-between shadow-md z-10">
        <div className="flex items-center space-x-3">
          <Cpu className="text-blue-400" />
          <h1 className="text-xl font-bold text-blue-100">
            TTPASM Trace Analyzer
          </h1>
        </div>

        <div className="flex items-center space-x-4">
          <input
            type="file"
            accept=".csv"
            ref={fileInputRef}
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current.click()}
            className="flex items-center px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded text-sm transition-colors border border-slate-600"
          >
            <Upload size={16} className="mr-2" /> Load Trace
          </button>
        </div>
      </div>

      {/* MAIN CONTENT GRID */}
      <div className="flex-1 grid grid-cols-12 gap-4 p-4 overflow-hidden">
        {/* LEFT COL: CODE TRACE */}
        <div className="col-span-4 bg-slate-800 rounded-lg border border-slate-700 flex flex-col overflow-hidden">
          <div className="p-2 bg-slate-850 border-b border-slate-700 text-xs font-bold text-slate-400 uppercase tracking-wider flex justify-between">
            <span>Execution Trace</span>
            <span>Line: {machineState?.lastRow.lineNum}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {csvData.map((row, idx) => {
              // Only render window around current step for performance if list is huge
              if (Math.abs(currentStep - idx) > 50) return null;

              const isActive = idx === currentStep;
              return (
                <div
                  key={idx}
                  ref={isActive ? bottomRef : null}
                  className={`flex text-sm p-1 rounded ${
                    isActive
                      ? "bg-blue-600/30 border-l-2 border-blue-400 text-white"
                      : "text-slate-500 hover:bg-slate-700/30"
                  }`}
                >
                  <span className="w-8 text-right opacity-50 mr-3">
                    {row.stepIndex}
                  </span>
                  <span className="w-12 text-emerald-400 mr-2">
                    {row.pc || "   "}
                  </span>
                  <span className="flex-1 truncate font-medium">
                    {row.code ||
                      (row.regChange ? (
                        <span className="text-yellow-500/70 italic">
                          ({row.regChange})
                        </span>
                      ) : (
                        <span className="opacity-20">...</span>
                      ))}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* MIDDLE COL: REGISTERS & DATAPATH */}
        <div className="col-span-5 flex flex-col space-y-4 overflow-y-auto">
          {/* REGISTERS CARD */}
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
            <div className="flex items-center space-x-2 mb-4 text-slate-400 text-xs uppercase tracking-wider">
              <Hash size={14} /> <span>Registers (Hex)</span>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {/* General Purpose Registers */}
            {["A", "B", "C"].map((reg) => (
              <div
                key={reg}
                className="bg-slate-900 p-3 rounded border border-slate-700 relative overflow-hidden group"
              >
                <div className="text-xs text-slate-500 absolute top-1 left-2">
                  REG {reg}
                </div>
                <div className={`text-3xl text-center font-bold font-mono mt-2 ${
        machineState?.registers[reg] !== '00' ? 'text-yellow-500' : 'text-emerald-400'
                  }`}>
                  {machineState?.registers[reg]}
                </div>
                <div className="text-xs text-center text-slate-500">
                  Dec: {machineState?.registersDec[reg]}
                </div>
              </div>
            ))}
              {/* D Register highlighted as SP */}
              <div className="bg-slate-900 p-3 rounded border border-blue-900/50 relative overflow-hidden col-span-3">
                <div className="text-xs text-blue-400 absolute top-1 left-2 flex items-center justify-between w-full pr-4">
                  <span>REG D (Pointer/Stack)</span>
                </div>
                <div className="text-3xl text-center font-bold text-blue-400 font-mono mt-2">
                  {machineState?.registers.D}
                </div>
                <div className="text-center text-xs text-slate-600 mt-1">
                  Points to Mem[{machineState?.registers.D}]
                </div>
              </div>
            </div>
          </div>

          {/* FLAGS CARD */}
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
            <div className="text-xs text-slate-400 uppercase tracking-wider mb-3">
              Status Flags
            </div>
            <div className="flex justify-between">
              {Object.entries(machineState?.flags || {}).map(([flag, val]) => (
                <div
                  key={flag}
                  className={`flex flex-col items-center p-2 rounded w-12 ${
                    val
                      ? "bg-yellow-500/20 border border-yellow-500/50"
                      : "bg-slate-900 border border-slate-800"
                  }`}
                >
                  <span
                    className={`font-bold ${
                      val ? "text-yellow-400" : "text-slate-600"
                    }`}
                  >
                    {flag}
                  </span>
                  <span
                    className={`text-xs mt-1 ${
                      val ? "text-yellow-200" : "text-slate-700"
                    }`}
                  >
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* CURRENT INSTRUCTION DETAIL */}
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-4 flex-1">
            <div className="text-xs text-slate-400 uppercase tracking-wider mb-2">
              Current Operation
            </div>
            <div className="text-lg text-white font-bold border-b border-slate-700 pb-2 mb-2">
              {machineState?.lastRow.code || "Cycle"}
            </div>
            <div className="space-y-2 text-sm">
              {machineState?.lastRow.regChange && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Register Update:</span>
                  <span className="text-yellow-400">
                    {machineState.lastRow.regChange}
                  </span>
                </div>
              )}
              {machineState?.lastRow.ramWrite && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Memory Write:</span>
                  <span className="text-red-400">
                    {machineState.lastRow.ramWrite}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COL: MEMORY / STACK */}
        <div className="col-span-3 bg-slate-800 rounded-lg border border-slate-700 flex flex-col overflow-hidden">
          <div className="p-2 bg-slate-850 border-b border-slate-700 text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center">
            <MemoryStick size={14} className="mr-2" /> Stack / Memory
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {stackView.length === 0 ? (
              <div className="text-slate-600 text-center mt-10 text-sm">
                Memory Empty
              </div>
            ) : (
              <div className="space-y-1">
                {stackView.map((slot) => (
                  <div
                    key={slot.addr}
                    className={`flex items-center justify-between p-1 px-2 rounded text-sm font-mono ${
                      slot.isSP
                        ? "bg-blue-600 text-white ring-2 ring-blue-400"
                        : "bg-slate-900 text-slate-400"
                    }`}
                  >
                    <span className="text-xs opacity-70">0x{slot.addr}</span>
                    <span
                      className={`font-bold ${
                        slot.val !== "00"
                          ? "text-emerald-400"
                          : "text-slate-600"
                      }`}
                    >
                      {slot.val}
                    </span>
                    {slot.isSP && (
                      <span className="text-[10px] bg-blue-800 px-1 rounded ml-2">
                        D (SP)
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FOOTER CONTROLS */}
      <div className="bg-slate-800 border-t border-slate-700 p-4 z-10">
        <div className="flex items-center space-x-4">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg transition-all"
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>

          <button
            onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            className="p-2 hover:bg-slate-700 rounded text-slate-300"
          >
            <ChevronLeft />
          </button>

          <div className="flex-1 mx-4">
            <input
              type="range"
              min="0"
              max={csvData.length > 0 ? csvData.length - 1 : 0}
              value={currentStep}
              onChange={(e) => {
                setCurrentStep(parseInt(e.target.value));
                setIsPlaying(false);
              }}
              className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>Start</span>
              <span>
                Step {currentStep} / {csvData.length - 1}
              </span>
              <span>End</span>
            </div>
          </div>

          <button
            onClick={() =>
              setCurrentStep(Math.min(csvData.length - 1, currentStep + 1))
            }
            className="p-2 hover:bg-slate-700 rounded text-slate-300"
          >
            <ChevronRight />
          </button>

          <select
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(parseInt(e.target.value))}
            className="bg-slate-900 text-slate-300 text-sm rounded border border-slate-600 p-1"
          >
            <option value={500}>Slow</option>
            <option value={100}>Normal</option>
            <option value={10}>Fast</option>
          </select>
        </div>
      </div>
    </div>
  );
};

export default TTPASMVisualizer;
