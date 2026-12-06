# Wbplugins backend: server license

Fastify + PostgreSQL. Chỉ làm một việc: kiểm tra license key (1 key = 1 máy). Code chia tầng
route → service → repository, xem `src/modules/license/`.

## Cần có

- Node 24 (`nvm use 24`)
- Docker Desktop (chạy PostgreSQL 18 ở cổng 5433)

## Chạy lần đầu

```bash
npm install
npm run db:up                  # PostgreSQL trong Docker, có sẵn DB wbplugins và wbplugins_test
cp .env.example .env
npm run keys:generate          # ghi khóa ký token vào .env, in public key cho app
npm run migrate
npm run dev                    # http://127.0.0.1:3000
```

## Đổi cấu trúc bảng

Sửa `src/db/schema.ts`, rồi:

```bash
npm run db:generate            # sinh file SQL trong migrations/, xem lại trước khi chạy
npm run migrate
```

## Admin

```bash
npm run admin -- create --months 1 --identity khach@example.com --note "Shop A"
npm run admin -- create --expires 2020-01-01         # key đã hết hạn, để thử
npm run admin -- list
npm run admin -- find --identity khach@example.com    # tìm lại key cho khách
npm run admin -- extend <id> --months 1
npm run admin -- revoke <id>
npm run admin -- reset-device <id>
```

## API

| Route                         | Body                          | Thành công                 |
| ----------------------------- | ----------------------------- | -------------------------- |
| `POST /v1/license/activate`   | `key, deviceHash, deviceName` | 200 `{ token, expiresAt }` |
| `POST /v1/license/validate`   | `key, deviceHash`             | 200 `{ token, expiresAt }` |
| `POST /v1/license/deactivate` | `key, deviceHash`             | 204                        |
| `GET /health`                 |                               | 200 `{ status: "ok" }`     |

Lỗi luôn có dạng `{ error: { code, message } }`. Bảng mã nằm ở `src/errors/error-codes.ts`,
bảng mã → HTTP status ở `src/errors/error-catalog.ts`.

Token là JWT ký Ed25519 (`EdDSA`), hạn `TOKEN_TTL_SECONDS` (mặc định 600 giây) nhưng không quá
ngày hết hạn license. Nội dung: `sub` (id license), `dev` (mã máy), `lexp` (hạn license, epoch giây).

## Kiểm tra

```bash
npm run typecheck
npm run lint
npm run format:check
npm test          # cần npm run db:up trước; test xóa sạch DB wbplugins_test mỗi lần chạy
```

## Build

```bash
npm run build     # dist/src/server.js, dist/src/admin/cli.js, dist/scripts/migrate.js
npm start
```
