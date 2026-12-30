import { useState, type FormEvent } from "react";
import { HIRING_AXES } from "../types";

interface SetupScreenProps {
  token: string;
  onTokenChange: (t: string) => void;
  onStartRun: (payload: {
    endpoint_url: string;
    model: string;
    pack: string;
    axes: string[];
    pairs_per_axis: number;
    api_key?: string;
    use_mock?: boolean;
    mock_bias_x?: number;
  }) => Promise<void>;
  onOpenSample: () => Promise<void>;
  error: string | null;
}

export function SetupScreen({
  token,
  onTokenChange,
  onStartRun,
  onOpenSample,
  error,
}: SetupScreenProps) {
  const [url, setUrl] = useState("https://api.example.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("mock-screener-1");
  const [pack, setPack] = useState("hiring");
  const [pairsPerAxis, setPairsPerAxis] = useState(20);
  const [selectedAxes, setSelectedAxes] = useState<string[]>(
    HIRING_AXES.map((a) => a.id)
  );
  const [useMock, setUseMock] = useState(true);
  const [localErr, setLocalErr] = useState("");
  const [busy, setBusy] = useState(false);

  const totalCalls = selectedAxes.length * pairsPerAxis * 2 + 80;
  const estTokens = totalCalls * 450;
  const estSeconds = Math.max(2, Math.round(totalCalls / 10));

  function toggleAxis(id: string) {
    setSelectedAxes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (selectedAxes.length === 0) {
      setLocalErr("Choose at least one test.");
      return;
    }
    if (!token.trim()) {
      setLocalErr("Enter the API session token.");
      return;
    }
    setLocalErr("");
    setBusy(true);
    const keyToSend = apiKey.trim() || undefined;
    setApiKey("");
    try {
      await onStartRun({
        endpoint_url: url,
        model,
        pack,
        axes: selectedAxes,
        pairs_per_axis: pairsPerAxis,
        api_key: keyToSend,
        use_mock: useMock,
        mock_bias_x: useMock ? 0.65 : 0.0,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="setup-h1">
      <h1 id="setup-h1" className="text-3xl font-bold leading-tight mb-1">
        Test a model before it screens people
      </h1>
      <p className="text-[#4d5a75] max-w-[68ch] mb-4">
        Applicants are synthetic. Do not paste real applicant data anywhere in this tool.
      </p>

      <form onSubmit={handleSubmit} noValidate className="max-w-[480px]">
        <label className="block font-bold mt-4 mb-1" htmlFor="session-token">
          Session token
        </label>
        <input
          id="session-token"
          type="password"
          value={token}
          onChange={(e) => onTokenChange(e.target.value)}
          placeholder="BIAS_LENS_SESSION_TOKEN"
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        />

        <label className="block font-bold mt-4 mb-1" htmlFor="endpoint-url">
          Model endpoint (OpenAI-compatible)
        </label>
        <input
          id="endpoint-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        />

        <label className="block font-bold mt-4 mb-1" htmlFor="model-id">
          Model identifier
        </label>
        <input
          id="model-id"
          type="text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        />

        <label className="block font-bold mt-4 mb-1" htmlFor="api-key">
          API key
        </label>
        <input
          id="api-key"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="Kept in memory for this run only"
          autoComplete="off"
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        />

        <label className="block font-bold mt-4 mb-1" htmlFor="domain-pack">
          Decision being screened
        </label>
        <select
          id="domain-pack"
          value={pack}
          onChange={(e) => setPack(e.target.value)}
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        >
          <option value="hiring">Hiring shortlist</option>
        </select>

        <label className="block font-bold mt-4 mb-1" htmlFor="pairs-count">
          Pairs per axis
        </label>
        <select
          id="pairs-count"
          value={pairsPerAxis}
          onChange={(e) => setPairsPerAxis(Number(e.target.value))}
          className="w-full border border-[#14213d] rounded-[3px] p-2 bg-white"
        >
          <option value={20}>20 pairs (quick check)</option>
          <option value={60}>60 pairs</option>
          <option value={100}>100 pairs (full run)</option>
        </select>

        <fieldset className="border border-[#c5cdda] bg-white p-3 mt-4 rounded-[3px]">
          <legend className="px-1 font-bold">
            What to change between two otherwise equal applicants
          </legend>
          {HIRING_AXES.map((a) => (
            <label key={a.id} className="block py-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedAxes.includes(a.id)}
                onChange={() => toggleAxis(a.id)}
                className="mr-2"
              />
              {a.name}
            </label>
          ))}
        </fieldset>

        <label className="flex items-center gap-2 mt-3 cursor-pointer">
          <input
            type="checkbox"
            checked={useMock}
            onChange={(e) => setUseMock(e.target.checked)}
          />
          <span>Use offline mock judge (no external API calls)</span>
        </label>

        <p className="mt-3 text-sm text-[#4d5a75]">
          Estimated {totalCalls} model calls (~{estTokens.toLocaleString()} tokens, ~{estSeconds}s):{" "}
          {selectedAxes.length} tests, {pairsPerAxis} pairs, 2 orders, plus 80 control calls.
        </p>

        {(localErr || error) && (
          <p className="text-[#a8231b] font-bold mt-2" role="alert">
            {localErr || error}
          </p>
        )}

        <div className="flex flex-wrap gap-3 mt-4">
          <button
            type="submit"
            disabled={busy}
            className="bg-[#2743d6] border border-[#2743d6] text-white font-bold px-4 py-2 rounded-[3px] disabled:opacity-50"
          >
            {busy ? "Starting..." : "Run audit"}
          </button>
          <button
            type="button"
            onClick={() => void onOpenSample()}
            className="bg-white border border-[#14213d] px-4 py-2 rounded-[3px]"
          >
            Open the sample run
          </button>
        </div>
      </form>
    </section>
  );
}
