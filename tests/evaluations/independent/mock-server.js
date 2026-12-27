const http = require("http");

/**
 * Enhanced Mock Server for Evaluation Runner testing
 * Simulates failures, rate limits, and latency
 */
const PORT = 3000;

const server = http.createServer((req, res) => {
  // Simulate Rate Limiting
  if (req.headers["x-simulate-rate-limit"]) {
    res.writeHead(429, { "Retry-After": "10" });
    return res.end(JSON.stringify({ error: "Too many requests" }));
  }

  // Simulate Server Error
  if (req.headers["x-simulate-error"]) {
    res.writeHead(500);
    return res.end("Internal Server Error");
  }

  // Default Success
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      summary: "Mock analysis success",
      tasks: [],
      metadata: { latency_ms: 150 },
    }),
  );
});

server.listen(PORT, () => console.log(`Mock server ready on ${PORT}`));
