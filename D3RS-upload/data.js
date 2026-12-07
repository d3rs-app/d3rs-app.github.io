/* D3RS fixture store.
   Screens talk only to `repository`. This file is the simulated source.
   A later build can replace the object without changing the screens.
   Nothing here is loaded from the network. */
(function () {
  const AGENT_NAMES = [
    "Scout",
    "Market Analyst",
    "Smart Money Intelligence",
    "Risk Guard",
    "Debate & Validation",
    "Performance & Reporting",
  ];

  function agents(rows) {
    if (rows.length !== 6) throw new Error("Each token needs six agents");
    return rows.map((row, index) => ({
      name: AGENT_NAMES[index],
      mode: "SIMULATED",
      verdict: row[0],
      note: row[1],
    }));
  }

  function factors(values) {
    const spec = [
      ["Smart Money", 25],
      ["Liquidity", 20],
      ["Volume & Momentum", 20],
      ["Holder Distribution", 15],
      ["Contract Security", 20],
    ];
    return spec.map(([label, weight], index) => ({
      label: label,
      weight: weight,
      value: values[index],
    }));
  }

  const solana = [
    {
      id: "orb7",
      symbol: "ORB-7",
      name: "Orbit Seven",
      score: 86,
      classification: "STRONG CANDIDATE",
      veto: false,
      factors: factors([22, 18, 16, 14, 16]),
      agents: agents([
        ["PASS", "Fixture shows a steady pool, not a one-block spike."],
        ["PASS", "Tape in this snapshot holds higher lows after the open."],
        ["PASS", "Sampled wallet flow is mixed, with no single wallet dominating."],
        ["CLEAR", "No veto. Mint and freeze flags in the fixture are clear."],
        ["PASS", "The five scored factors agree. Nothing was left unknown."],
        ["PASS", "Filed as a research note. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated pool tape", observedAt: "2026-12-07 11:57:12 UTC", confidence: "0.84 · high" },
        { source: "Simulated holder snapshot", observedAt: "2026-12-07 11:56:40 UTC", confidence: "0.79 · high" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 11:55:02 UTC", confidence: "0.91 · high" },
      ],
    },
    {
      id: "nereid",
      symbol: "NRD",
      name: "Nereid",
      score: 71,
      classification: "WATCHLIST",
      veto: false,
      factors: factors([18, 14, 15, 10, 14]),
      agents: agents([
        ["WATCH", "Pool exists, but the fixture depth is only moderate."],
        ["WATCH", "Momentum is positive and uneven. Not a clean trend."],
        ["PASS", "Wallet sample does not show a coordinated dump."],
        ["CLEAR", "No veto. Contract flags are acceptable in this scan."],
        ["WATCH", "Score sits in the watch band. Debate does not upgrade it."],
        ["WATCH", "Kept on the research log. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated pool tape", observedAt: "2026-12-07 11:44:18 UTC", confidence: "0.73 · medium" },
        { source: "Simulated wallet-flow sample", observedAt: "2026-12-07 11:43:01 UTC", confidence: "0.68 · medium" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 11:40:22 UTC", confidence: "0.88 · high" },
      ],
    },
    {
      id: "velum",
      symbol: "VLM",
      name: "Velum",
      score: 44,
      classification: "HIGH RISK",
      veto: true,
      factors: factors([9, 8, 10, 7, 10]),
      agents: agents([
        ["FAIL", "Depth in the fixture is thin relative to the printed volume."],
        ["FAIL", "Volume arrived in two bursts and did not hold."],
        ["FAIL", "Wallet sample is concentrated in a handful of holders."],
        ["VETO", "Risk Guard vetoes this candidate. Concentration plus a live mint authority in the fixture."],
        ["FAIL", "Debate upholds the veto. The other desks do not outvote Risk Guard."],
        ["FAIL", "Recorded as blocked. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated holder snapshot", observedAt: "2026-12-07 11:49:36 UTC", confidence: "0.86 · high" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 11:49:11 UTC", confidence: "0.93 · high" },
        { source: "Simulated pool tape", observedAt: "2026-12-07 11:48:02 UTC", confidence: "0.71 · medium" },
      ],
    },
    {
      id: "kestrel",
      symbol: "KST",
      name: "Kestrel",
      score: 22,
      classification: "REJECT",
      veto: false,
      factors: factors([3, 4, 4, 3, 8]),
      agents: agents([
        ["FAIL", "Almost no durable pool in the fixture."],
        ["FAIL", "Printed volume fades within the snapshot window."],
        ["FAIL", "Wallet sample is too small to support a claim."],
        ["CLEAR", "No separate veto. The score itself is a reject."],
        ["FAIL", "Debate agrees with the reject. No factor is strong."],
        ["FAIL", "Closed as a reject note. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated pool tape", observedAt: "2026-12-07 10:52:44 UTC", confidence: "0.77 · high" },
        { source: "Simulated holder snapshot", observedAt: "2026-12-07 10:51:19 UTC", confidence: "0.62 · medium" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 10:50:03 UTC", confidence: "0.81 · high" },
      ],
    },
    {
      id: "drift",
      symbol: "DRF",
      name: "Driftglass",
      score: null,
      classification: "INSUFFICIENT DATA",
      veto: false,
      factors: factors([null, 8, null, null, 6]),
      agents: agents([
        ["INSUFFICIENT", "Scout cannot confirm a stable pool from this fixture."],
        ["INSUFFICIENT", "Volume window is missing. No momentum call."],
        ["INSUFFICIENT", "Smart-money sample was not in the snapshot."],
        ["CLEAR", "Not a veto. Missing fields are unknown, not a pass."],
        ["INSUFFICIENT", "Debate will not fill unknown factors with a guess."],
        ["INSUFFICIENT", "Filed as incomplete. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated pool tape", observedAt: "2026-12-07 11:41:27 UTC", confidence: "0.41 · low" },
        { source: "Simulated holder snapshot", observedAt: "2026-12-07 11:41:27 UTC", confidence: "0.00 · missing" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 11:38:55 UTC", confidence: "0.55 · low" },
      ],
    },
    {
      id: "halcyon",
      symbol: "HCY",
      name: "Halcyon",
      score: 78,
      classification: "WATCHLIST",
      veto: false,
      factors: factors([19, 16, 17, 13, 13]),
      agents: agents([
        ["WATCH", "Pool is real in the fixture, with a short trading history."],
        ["PASS", "Momentum is orderly across the snapshot."],
        ["WATCH", "Wallet flow is constructive and still concentrated."],
        ["CLEAR", "No veto. Security score is acceptable, not strong."],
        ["WATCH", "Debate leaves it on watch. One strong day is not enough."],
        ["WATCH", "Logged for the next fixture. No order was sent."],
      ]),
      evidence: [
        { source: "Simulated pool tape", observedAt: "2026-12-07 11:06:14 UTC", confidence: "0.80 · high" },
        { source: "Simulated wallet-flow sample", observedAt: "2026-12-07 11:05:48 UTC", confidence: "0.66 · medium" },
        { source: "Simulated contract scan", observedAt: "2026-12-07 11:02:33 UTC", confidence: "0.84 · high" },
      ],
    },
  ];

  const m5 = [[4187.2,4187.58,4187.02,4187.39],[4187.39,4187.57,4186.6,4186.97],[4186.97,4187.6,4186.59,4187.36],[4187.36,4187.81,4187.34,4187.72],[4187.72,4187.75,4187.33,4187.52],[4187.52,4188.38,4187.47,4188.1],[4188.1,4188.55,4187.69,4188.45],[4188.45,4188.89,4187.93,4188.08],[4188.08,4188.5,4187.41,4187.54],[4187.54,4187.68,4186.88,4187.35],[4187.35,4187.74,4186.83,4186.89],[4186.89,4187.35,4186.41,4186.84],[4186.84,4187.33,4186.23,4186.42],[4186.42,4186.8,4186.4,4186.59],[4186.59,4186.61,4185.86,4186.09],[4186.09,4186.54,4185.87,4186.09],[4186.09,4186.27,4185.38,4185.63],[4185.63,4185.73,4185.39,4185.46],[4185.46,4185.86,4185.26,4185.48],[4185.48,4186.39,4185.4,4185.97],[4185.97,4186.53,4185.74,4186.35],[4186.35,4186.5,4186.03,4186.17],[4186.17,4186.69,4186.05,4186.26],[4186.26,4187.04,4185.78,4186.77],[4186.77,4187.41,4186.48,4187.02],[4187.02,4187.07,4186.71,4186.94],[4186.94,4187.37,4186.91,4186.92],[4186.92,4187.21,4186.48,4186.59],[4186.59,4186.78,4186.41,4186.54],[4186.54,4186.98,4186.13,4186.54],[4186.54,4186.69,4186.06,4186.54],[4186.54,4187.1,4186.2,4186.7]];
  const m15 = [[4164,4164.32,4163.72,4164.24],[4164.24,4165.36,4163.57,4164.92],[4164.92,4165.18,4164.84,4164.94],[4164.94,4165.97,4164.77,4165.26],[4165.26,4166.37,4165.17,4165.76],[4165.76,4165.9,4165.47,4165.83],[4165.83,4166.43,4165.08,4165.78],[4165.78,4166.48,4165.04,4165.68],[4165.68,4165.87,4165.47,4165.53],[4165.53,4167.38,4165.06,4166.8],[4166.8,4167.31,4166.65,4166.81],[4166.81,4167.4,4166.72,4167.03],[4167.03,4168.31,4166.62,4167.97],[4167.97,4168.79,4167.4,4168.72],[4168.72,4168.91,4168.35,4168.7],[4168.7,4169.32,4168.53,4168.9],[4168.9,4170.36,4168.85,4169.66],[4169.66,4170.25,4169.18,4169.86],[4169.86,4169.93,4169.15,4169.62],[4169.62,4169.98,4169.51,4169.8],[4169.8,4171.34,4169.23,4170.9],[4170.9,4171.9,4170.89,4171.42],[4171.42,4172.42,4171.13,4172.19],[4172.19,4173.13,4171.85,4172.6],[4172.6,4173.24,4172.37,4172.84],[4172.84,4173.7,4172.21,4173.25],[4173.25,4174.89,4172.76,4174.56],[4174.56,4175.67,4174.13,4175.37],[4175.37,4176.28,4175.06,4176.25],[4176.25,4178.08,4175.96,4177.59],[4177.59,4179.58,4177.01,4178.93],[4178.93,4183.4,4178.2,4182]];
  const h1 = [[4138,4141.15,4137.53,4140.25],[4140.25,4141.22,4140.1,4140.3],[4140.3,4141.67,4139.77,4141.46],[4141.46,4144.43,4140.98,4143.57],[4143.57,4145.68,4142.64,4145.01],[4145.01,4146.63,4144.24,4145.92],[4145.92,4147.51,4145.77,4146.97],[4146.97,4147.1,4146.46,4146.96],[4146.96,4147.95,4145.99,4147.16],[4147.16,4148.85,4146.73,4148.47],[4148.47,4149.71,4148.17,4148.99],[4148.99,4149.46,4148.56,4149.28],[4149.28,4150.11,4148.46,4150.09],[4150.09,4152.38,4149.51,4151.52],[4151.52,4152.52,4150.95,4152.01],[4152.01,4152.48,4151.96,4152.14],[4152.14,4153.17,4151.44,4152.51],[4152.51,4153.96,4152.3,4153],[4153,4154.65,4152,4154.15],[4154.15,4156.34,4153.98,4155.59],[4155.59,4158.57,4155.44,4157.62],[4157.62,4159.11,4156.81,4159.05],[4159.05,4161.56,4158.47,4160.73],[4160.73,4163.83,4160.7,4162.82],[4162.82,4165.3,4162.73,4164.92],[4164.92,4165.99,4164.58,4165.83],[4165.83,4167.06,4165.45,4166.92],[4166.92,4167.46,4165.88,4167.17],[4167.17,4170.2,4166.51,4169.45],[4169.45,4171.13,4169.43,4170.58],[4170.58,4172.28,4169.83,4171.71],[4171.71,4174.5,4170.78,4174.5]];
  const h4 = [[4264,4264.81,4261.97,4262.65],[4262.65,4262.8,4260.44,4260.94],[4260.94,4261.02,4259.09,4260.34],[4260.34,4261.2,4257.55,4258.48],[4258.48,4259.04,4256.78,4257.65],[4257.65,4257.95,4256.24,4256.27],[4256.27,4256.49,4255.05,4255.51],[4255.51,4255.87,4255.13,4255.2],[4255.2,4255.5,4251.33,4252.36],[4252.36,4253.63,4249.48,4249.67],[4249.67,4250.57,4246.85,4247.36],[4247.36,4248.52,4246.26,4247.23],[4247.23,4248.03,4245.66,4247.04],[4247.04,4247.75,4245.28,4245.69],[4245.69,4246.67,4242.54,4243.38],[4243.38,4243.45,4241.59,4242.84],[4242.84,4243.2,4241.5,4241.83],[4241.83,4242.16,4238.05,4239.07],[4239.07,4240.25,4238.68,4238.96],[4238.96,4239.14,4238.54,4238.78],[4238.78,4239.01,4237.6,4238.31],[4238.31,4238.94,4236.76,4237.44],[4237.44,4237.78,4235.69,4236.68],[4236.68,4236.9,4233.75,4234.57],[4234.57,4234.8,4231.61,4232.83],[4232.83,4233.8,4229.71,4230.78],[4230.78,4231.9,4230.59,4230.62],[4230.62,4230.79,4228.68,4229.18],[4229.18,4229.7,4225.49,4226.63],[4226.63,4227.12,4225.57,4226.5],[4226.5,4226.7,4225.55,4226.38],[4226.38,4227.1,4206.1,4208]];

  function book(partial) {
    return partial;
  }

  const xau = {
    M5: book({
      timeframe: "M5",
      last: 4186.7,
      trend: "Range",
      volatility: "Compressed",
      structure: "Overlapping bars",
      support: "4,185.30",
      resistance: "4,188.90",
      signal: "NO TRADE",
      rationale: "Bars overlap inside a tight range. This snapshot has no clean side.",
      invalidation: "—",
      entry: "—",
      sl: "—",
      tp: "—",
      rMultiple: "—",
      levelNote: "No simulated stop or target, because the signal is no trade.",
      risk: {
        result: "STAND ASIDE",
        note: "Independent check agrees there is nothing to do. This is not an order, and it does not change the signal card.",
      },
      candles: m5,
    }),
    M15: book({
      timeframe: "M15",
      last: 4182,
      trend: "Up",
      volatility: "Moderate",
      structure: "Higher low",
      support: "4,178.10",
      resistance: "4,194.00",
      signal: "BUY",
      rationale: "The last pullback held near 4,178.10 and the fixture closed at 4,182.00. Research only.",
      invalidation: "4,176.00",
      entry: "4,182.00",
      sl: "4,176.00",
      tp: "4,194.00",
      rMultiple: "2.0R",
      levelNote: "Stop and target are simulated distances on this fixture. Nothing is working an order.",
      risk: {
        result: "REJECTED",
        note: "The research card says buy. The independent check rejects it: session liquidity in this snapshot is too thin. Rejection does not rewrite the signal, and no order is sent.",
      },
      candles: m15,
    }),
    H1: book({
      timeframe: "H1",
      last: 4174.5,
      trend: "Up",
      volatility: "Normal",
      structure: "Break and hold",
      support: "4,162.00",
      resistance: "4,199.50",
      signal: "BUY",
      rationale: "The fixture trend is up and the last bar held above the prior pause. Research only.",
      invalidation: "4,162.00",
      entry: "4,174.50",
      sl: "4,162.00",
      tp: "4,199.50",
      rMultiple: "2.0R",
      levelNote: "Stop and target are simulated distances on this fixture. Nothing is working an order.",
      risk: {
        result: "APPROVED",
        note: "Independent check accepts the research idea for the paper journal only. Stage 3 stays locked. No order is sent.",
      },
      candles: h1,
    }),
    H4: book({
      timeframe: "H4",
      last: 4208,
      trend: "Down",
      volatility: "Elevated",
      structure: "Lower high",
      support: "4,184.00",
      resistance: "4,220.00",
      signal: "SELL",
      rationale: "The fixture makes lower highs and the last bar closed down at 4,208.00. Research only.",
      invalidation: "4,220.00",
      entry: "4,208.00",
      sl: "4,220.00",
      tp: "4,184.00",
      rMultiple: "2.0R",
      levelNote: "Stop and target are simulated distances on this fixture. Nothing is working an order.",
      risk: {
        result: "APPROVED",
        note: "Independent check accepts the research idea for the paper journal only. It is not approval to trade a demo account. No order is sent.",
      },
      candles: h4,
    }),
  };

  const journal = [
    {
      id: "js-orb7",
      engine: "solana",
      filters: ["strong"],
      badge: "STRONG CANDIDATE",
      title: "ORB-7 kept as a strong candidate",
      time: "2026-12-07 11:20 UTC",
      summary: "All five factors scored. Risk veto is no.",
      body: "The research log keeps Orbit Seven on the strong list for this fixture. Holder distribution was present, so the score is complete. This note does not buy the token.",
      facts: [
        ["Token", "ORB-7 · Orbit Seven"],
        ["Score", "86 / 100"],
        ["Risk veto", "No"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "js-nereid",
      engine: "solana",
      filters: ["watch"],
      badge: "WATCHLIST",
      title: "NRD left on watch",
      time: "2026-12-07 11:28 UTC",
      summary: "Score 71. Depth is only moderate.",
      body: "Nereid stays on the watchlist. Debate did not upgrade it. The note is a research record only.",
      facts: [
        ["Token", "NRD · Nereid"],
        ["Score", "71 / 100"],
        ["Risk veto", "No"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "js-velum",
      engine: "solana",
      filters: ["risk"],
      badge: "HIGH RISK",
      title: "VLM blocked by Risk Guard",
      time: "2026-12-07 11:49 UTC",
      summary: "Veto is yes. Concentration and mint authority.",
      body: "Velum is high risk because Risk Guard vetoed the fixture. The other desks do not override that veto. No order was sent.",
      facts: [
        ["Token", "VLM · Velum"],
        ["Score", "44 / 100"],
        ["Risk veto", "Yes"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "js-kestrel",
      engine: "solana",
      filters: ["reject"],
      badge: "REJECT",
      title: "KST closed as a reject",
      time: "2026-12-07 10:55 UTC",
      summary: "Score 22. No factor is strong.",
      body: "Kestrel is a reject on the scored fixture. Risk Guard did not need a separate veto. No order was sent.",
      facts: [
        ["Token", "KST · Kestrel"],
        ["Score", "22 / 100"],
        ["Risk veto", "No"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "js-drift",
      engine: "solana",
      filters: ["insufficient"],
      badge: "INSUFFICIENT DATA",
      title: "DRF left incomplete",
      time: "2026-12-07 11:41 UTC",
      summary: "Three factors are UNKNOWN. Known subtotal 14.",
      body: "Driftglass is not scored as a full candidate. Smart Money, Volume & Momentum, and Holder Distribution are UNKNOWN. The desk does not invent those values.",
      facts: [
        ["Token", "DRF · Driftglass"],
        ["Score", "Incomplete"],
        ["Unknown", "Smart Money, Volume & Momentum, Holder Distribution"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "js-halcyon",
      engine: "solana",
      filters: ["watch"],
      badge: "WATCHLIST",
      title: "HCY stays on watch",
      time: "2026-12-07 11:05 UTC",
      summary: "Score 78. History in the fixture is short.",
      body: "Halcyon scores well and still stays on watch because the fixture history is short. No order was sent.",
      facts: [
        ["Token", "HCY · Halcyon"],
        ["Score", "78 / 100"],
        ["Risk veto", "No"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "jx-h1",
      engine: "xauusd",
      filters: ["buy", "open"],
      badge: "BUY",
      state: "OPEN",
      title: "H1 buy idea, risk approved",
      time: "2026-12-07 12:02 UTC",
      summary: "Paper journal only. Independent risk approved the note.",
      body: "The H1 research card is a buy and the independent check approved it for the paper journal. Stage 3 is still locked. No order was sent.",
      facts: [
        ["Book", "XAUUSD demo book · stage 2"],
        ["Side", "Buy"],
        ["Entry", "4,174.50"],
        ["Simulated SL", "4,162.00"],
        ["Simulated TP", "4,199.50"],
        ["R-multiple", "2.0R"],
        ["Risk validation", "Approved"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "jx-m15",
      engine: "xauusd",
      filters: ["buy", "open"],
      badge: "BUY",
      state: "OPEN",
      title: "M15 buy idea, risk rejected",
      time: "2026-12-07 11:40 UTC",
      summary: "Signal says buy. Independent risk rejected the note.",
      body: "The M15 research card still says buy. The independent check rejected it because liquidity in the fixture is thin. Both results are kept. No order was sent.",
      facts: [
        ["Book", "XAUUSD demo book · stage 2"],
        ["Side", "Buy"],
        ["Entry", "4,182.00"],
        ["Simulated SL", "4,176.00"],
        ["Simulated TP", "4,194.00"],
        ["R-multiple", "2.0R"],
        ["Risk validation", "Rejected"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "jx-h4",
      engine: "xauusd",
      filters: ["sell", "closed"],
      badge: "SELL",
      state: "CLOSED",
      title: "H4 sell idea marked closed",
      time: "2026-12-07 09:15 UTC",
      summary: "Fixture result +1.4R. Not a broker fill.",
      body: "This closed row is a paper-journal fixture with a printed result of +1.4R. It is not a fill, not a broker statement, and not Stage 3. No order was sent.",
      facts: [
        ["Book", "XAUUSD demo book · stage 2"],
        ["Side", "Sell"],
        ["Entry", "4,208.00"],
        ["Simulated SL", "4,220.00"],
        ["Simulated TP", "4,184.00"],
        ["Fixture result", "+1.4R"],
        ["Risk validation", "Approved for the note only"],
        ["Order", "None sent"],
      ],
    },
    {
      id: "jx-m5",
      engine: "xauusd",
      filters: ["flat", "closed"],
      badge: "NO TRADE",
      state: "CLOSED",
      title: "M5 left as no trade",
      time: "2026-12-07 12:06 UTC",
      summary: "Range fixture. Independent check stands aside.",
      body: "The M5 card is no trade. There is no simulated stop or target. The row is closed because there was nothing to journal as a position. No order was sent.",
      facts: [
        ["Book", "XAUUSD demo book · stage 2"],
        ["Side", "No trade"],
        ["Entry", "—"],
        ["Simulated SL", "—"],
        ["Simulated TP", "—"],
        ["R-multiple", "—"],
        ["Risk validation", "Stand aside"],
        ["Order", "None sent"],
      ],
    },
  ];

  const fixtures = {
    about: {
      name: "D3RS",
      version: "0.1.0",
      build: "Web preview PWA",
      dataSource: "SIMULATED",
    },
    system: {
      engines: [
        {
          id: "core",
          name: "Core",
          status: "OK",
          freshness: "2s",
          note: "Heartbeat on this fixture is nominal.",
          accent: "core",
        },
        {
          id: "solana",
          name: "Solana engine",
          status: "DEGRADED",
          freshness: "14 min",
          note: "Holder snapshot is late on one mint in this fixture.",
          accent: "sol",
        },
        {
          id: "xau",
          name: "XAUUSD engine",
          status: "OK",
          freshness: "21s",
          note: "Simulated bar tape is current for this fixture.",
          accent: "xau",
          extra: { label: "Stage 3 Exness demo", status: "NOT CONNECTED" },
        },
      ],
      freshness: [
        { label: "Core heartbeat", at: "2026-12-07 12:12:02 UTC", state: "OK" },
        { label: "Solana fixture", at: "2026-12-07 11:58:04 UTC", state: "DEGRADED" },
        { label: "XAUUSD fixture", at: "2026-12-07 12:11:41 UTC", state: "OK" },
      ],
      balances: {
        paper: {
          book: "Paper book",
          engine: "Solana",
          amount: "12,480.00",
          unit: "USDC",
          note: "Paper research ledger. Not withdrawable. Not part of the XAUUSD demo book.",
        },
        demo: {
          book: "Demo book",
          engine: "XAUUSD",
          amount: "50,000.00",
          unit: "USD",
          note: "Stage 2 paper ledger. Not part of the Solana paper book. Stage 3 is locked.",
        },
        separation: "These ledgers are independent. D3RS never adds them together.",
      },
    },
    alerts: [
      {
        id: "a1",
        engine: "SOLANA",
        title: "Risk Guard veto on VLM",
        time: "11:49 UTC",
        kind: "solana",
        ref: "velum",
      },
      {
        id: "a2",
        engine: "SOLANA",
        title: "Holder data missing on DRF",
        time: "11:41 UTC",
        kind: "solana",
        ref: "drift",
      },
      {
        id: "a3",
        engine: "XAUUSD",
        title: "M5 range, no trade",
        time: "12:06 UTC",
        kind: "xau",
        ref: "M5",
      },
      {
        id: "a4",
        engine: "CORE",
        title: "Heartbeat nominal",
        time: "12:12 UTC",
        kind: "none",
        ref: "",
      },
    ],
    solana: solana,
    xau: xau,
    journal: journal,
    features: [
      { name: "Global health overview", status: "DONE" },
      { name: "Separate paper and demo balances", status: "DONE" },
      { name: "Solana candidate list and detail", status: "DONE" },
      { name: "Score breakdown with explicit UNKNOWN", status: "DONE" },
      { name: "Six agent verdicts, simulated mode", status: "DONE" },
      { name: "XAUUSD stages, with Stage 3 locked", status: "DONE" },
      { name: "Timeframe switch and simulated chart", status: "DONE" },
      { name: "Research signal and independent risk", status: "DONE" },
      { name: "Journal segments, filters, and detail", status: "DONE" },
      { name: "Kill-switch toggles, visual only", status: "DONE" },
      { name: "Installable PWA and offline shell", status: "DONE" },
      { name: "Solana simulated portfolio", status: "DONE" },
      { name: "In-app help", status: "DONE" },
      { name: "Live Solana market data", status: "NOT TESTED" },
      { name: "Live XAUUSD market data", status: "NOT TESTED" },
      { name: "Wallet connection", status: "BLOCKED" },
      { name: "Account login", status: "BLOCKED" },
      { name: "MT5 connection", status: "BLOCKED" },
      { name: "Stage 3 Exness demo trading", status: "BLOCKED" },
      { name: "Order execution", status: "BLOCKED" },
      { name: "Automatic trading", status: "BLOCKED" },
      { name: "Analytics or trackers", status: "BLOCKED" },
      { name: "Android APK", status: "PENDING" },
      { name: "Native iOS build", status: "PENDING" },
    ],
    theme: {
      name: "D3RS Aurora",
      summary: "Dark navy with blue, cyan, green, purple, and gold accents.",
    },
    solanaDesk: {
      equity: 12480,
      start: 12000,
      pnl: 480,
      allocated: 7650,
      available: 4830,
      unit: "USDC",
      sleeves: [
        { id: "watch", amount: 4200, cap: 5000 },
        { id: "reserve", amount: 3450, cap: 4000 },
        { id: "free", amount: 4830, cap: 12480 },
      ],
      ranges: {
        hari: [12310, 12318, 12305, 12322, 12340, 12328, 12355, 12348, 12370, 12362, 12380, 12374, 12390, 12402, 12396, 12410, 12418, 12405, 12422, 12430, 12416, 12440, 12452, 12480],
        minggu: [12040, 12110, 12080, 12240, 12310, 12390, 12480],
        bulan: [12000, 11940, 12080, 12160, 12020, 12280, 12340, 12210, 12390, 12420, 12370, 12480],
      },
      ledger: [
        { id: "l1", kind: "plus", amount: 4200, time: "2026-12-07 11:20 UTC" },
        { id: "l2", kind: "plus", amount: 3450, time: "2026-12-07 11:05 UTC" },
        { id: "l3", kind: "block", amount: 0, time: "2026-12-07 11:49 UTC" },
        { id: "l4", kind: "flat", amount: 0, time: "2026-12-07 11:41 UTC" },
      ],
      logs: [
        { id: "g1", time: "12:12 UTC", engine: "CORE" },
        { id: "g2", time: "11:58 UTC", engine: "SOLANA" },
        { id: "g3", time: "11:49 UTC", engine: "SOLANA" },
        { id: "g4", time: "11:41 UTC", engine: "SOLANA" },
      ],
    },
  };

  function knownSum(token) {
    return token.factors.reduce((sum, factor) => sum + (factor.value == null ? 0 : factor.value), 0);
  }

  function assertFixtures() {
    const allowed = ["STRONG CANDIDATE", "WATCHLIST", "HIGH RISK", "REJECT", "INSUFFICIENT DATA"];
    fixtures.solana.forEach((token) => {
      const unknown = token.factors.filter((factor) => factor.value == null).length;
      const sum = knownSum(token);
      token.factors.forEach((factor) => {
        if (factor.value != null && (factor.value < 0 || factor.value > factor.weight)) {
          throw new Error("Factor out of range on " + token.id);
        }
      });
      if (unknown === 0 && sum !== token.score) throw new Error("Score mismatch on " + token.id);
      if (unknown > 0 && token.score != null) throw new Error("Incomplete token has a full score: " + token.id);
      if (unknown > 0 && token.classification !== "INSUFFICIENT DATA") {
        throw new Error("Unknown factors must be insufficient: " + token.id);
      }
      if (!allowed.includes(token.classification)) throw new Error("Bad class " + token.id);
      if (token.agents.length !== 6) throw new Error("Agent count " + token.id);
      token.agents.forEach((agent, index) => {
        if (agent.name !== AGENT_NAMES[index] || agent.mode !== "SIMULATED") {
          throw new Error("Agent row " + token.id);
        }
      });
      if (!token.evidence.length) throw new Error("Evidence " + token.id);
    });
    ["M5", "M15", "H1", "H4"].forEach((tf) => {
      const book = fixtures.xau[tf];
      if (!book || book.candles.length < 16) throw new Error("Candles " + tf);
      if (!["BUY", "SELL", "NO TRADE"].includes(book.signal)) throw new Error("Signal " + tf);
      if (!book.risk || !book.risk.result) throw new Error("Risk " + tf);
    });
    fixtures.journal.forEach((entry) => {
      if (entry.engine !== "solana" && entry.engine !== "xauusd") throw new Error("Journal engine");
    });
    if (fixtures.system.balances.total != null) throw new Error("Balances must stay separate");
    const desk = fixtures.solanaDesk;
    const sleeveSum = desk.sleeves.reduce((sum, row) => sum + row.amount, 0);
    if (sleeveSum !== desk.equity) throw new Error("Solana sleeves must equal equity");
    if (desk.allocated + desk.available !== desk.equity) throw new Error("Solana allocation");
    if (desk.equity !== 12480 || desk.pnl !== desk.equity - desk.start) throw new Error("Solana book");
    if (JSON.stringify(desk).includes("50000")) throw new Error("XAUUSD leaked into Solana desk");
    Object.keys(desk.ranges).forEach((key) => {
      const series = desk.ranges[key];
      if (series[series.length - 1] !== desk.equity) throw new Error("Curve " + key);
    });
  }

  assertFixtures();

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const repository = {
    about: function () { return copy(fixtures.about); },
    theme: function () { return copy(fixtures.theme); },
    system: function () { return copy(fixtures.system); },
    alerts: function () { return copy(fixtures.alerts); },
    solanaCandidates: function () {
      return fixtures.solana.map((token) => ({
        id: token.id,
        symbol: token.symbol,
        name: token.name,
        score: token.score,
        knownSubtotal: knownSum(token),
        classification: token.classification,
        veto: token.veto,
      }));
    },
    solanaDetail: function (id) {
      const token = fixtures.solana.find((item) => item.id === id);
      if (!token) return null;
      const detail = copy(token);
      detail.knownSubtotal = knownSum(token);
      return detail;
    },
    xauTimeframes: function () { return ["M5", "M15", "H1", "H4"]; },
    xau: function (timeframe) {
      return fixtures.xau[timeframe] ? copy(fixtures.xau[timeframe]) : null;
    },
    journal: function (engine) {
      return copy(fixtures.journal.filter((entry) => entry.engine === engine));
    },
    journalEntry: function (id) {
      const entry = fixtures.journal.find((item) => item.id === id);
      return entry ? copy(entry) : null;
    },
    features: function () { return copy(fixtures.features); },
    solanaDesk: function () { return copy(fixtures.solanaDesk); },
  };

  window.D3RS = { repository: repository };
})();
