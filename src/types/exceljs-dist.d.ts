/**
 * Браузерная сборка ExcelJS (поле "browser" в package.json).
 * Импортируем её напрямую, чтобы в клиентский бандл и SSR не попадала
 * Node-версия с потоковыми модулями и unzipper.
 */
declare module "exceljs/dist/exceljs.min.js" {
  const ExcelJS: typeof import("exceljs");
  export default ExcelJS;
}
