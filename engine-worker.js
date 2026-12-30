// Classic worker: receives the Stockfish module the page compiled, then runs the stock engine script with it.
// The stock script fetches and compiles its own WebAssembly file; both steps are answered with the shared module.
"use strict";

self.onmessage = ({ data }) => {
  if (!data?.stockfishModule) return;
  const { stockfishModule, script } = data;
  // The stock script installs its own message handler only when none is set.
  self.onmessage = null;
  self.fetch = () => Promise.resolve(new Response(new Uint8Array(0)));
  WebAssembly.instantiateStreaming = async (_response, imports) => ({
    module: stockfishModule,
    instance: await WebAssembly.instantiate(stockfishModule, imports),
  });
  importScripts(script);
};
