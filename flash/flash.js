// The source of custom_components/roost_builder/frontend/roost-flash.js. Build it with: npm ci && npm run build:flash
import { ESPLoader, Transport } from "esptool-js";

/**
 * Write the whole software (the ESPHome "factory" file) to a panel plugged in over USB.
 * @param {SerialPort} port the port the person picked in the browser
 * @param {Uint8Array} data the factory file, written from address 0
 * @param {(part: number) => void} [onProgress] 0 to 1
 * @param {(line: string) => void} [onLog] what esptool says
 * @returns {Promise<string>} the chip esptool found
 */
export async function flash(port, data, onProgress, onLog) {
  const transport = new Transport(port, false);
  const say = (line) => { try { onLog?.(String(line)); } catch { /* the page may be gone */ } };
  const loader = new ESPLoader({ transport, baudrate: 460800, terminal: { clean() {}, writeLine: say, write: say } });
  try {
    const chip = await loader.main();
    await loader.writeFlash({
      fileArray: [{ data, address: 0 }],
      flashMode: "keep",
      flashFreq: "keep",
      flashSize: "keep",
      eraseAll: true,
      compress: true,
      reportProgress: (_file, written, total) => onProgress?.(total ? written / total : 0),
    });
    await loader.after("hard_reset");
    return chip;
  } finally {
    try { await transport.disconnect(); } catch { /* already closed */ }
  }
}
