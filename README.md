# Wbplugins backend: server license

Fastify + PostgreSQL. Chỉ làm một việc: kiểm tra license key và đếm số máy, số cửa hàng của mỗi
key. Code chia tầng route → service → repository, xem `src/modules/`.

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
npm run admin -- create --months 1 --devices 2 --shops 3 --identity khach@example.com
npm run admin -- create --expires 2020-01-01         # key đã hết hạn, để thử
npm run admin -- list
npm run admin -- find --identity khach@example.com    # tìm lại key cho khách
npm run admin -- extend <id> --months 1
npm run admin -- revoke <id>
npm run admin -- limits <id> --devices 2 --shops 5
npm run admin -- devices <id>                         # máy đang gắn và số shop mỗi máy
npm run admin -- reset-device <id> --device 8F2C-41D9  # bỏ --device để gỡ mọi máy
```

## API

| Route                         | Body                          | Thành công                 |
| ----------------------------- | ----------------------------- | -------------------------- |
| `POST /v1/license/activate`   | `key, deviceHash, deviceName` | 200 `{ token, expiresAt }` |
| `POST /v1/license/validate`   | `key, deviceHash`             | 200 `{ token, expiresAt }` |
| `POST /v1/license/deactivate` | `key, deviceHash`             | 204                        |
| `POST /v1/shops/register`     | `key, deviceHash, shopHash`   | 200 `{ token, expiresAt }` |
| `POST /v1/shops/release`      | `key, deviceHash, shopHash`   | 200 `{ token, expiresAt }` |
| `GET /health`                 |                               | 200 `{ status: "ok" }`     |

Lỗi luôn có dạng `{ error: { code, message } }`. Bảng mã nằm ở `src/errors/error-codes.ts`,
bảng mã → HTTP status ở `src/errors/error-catalog.ts`.

Token là JWT ký Ed25519 (`EdDSA`), hạn `TOKEN_TTL_SECONDS` (mặc định 600 giây) nhưng không quá
ngày hết hạn license. Nội dung: `sub` (id license), `dev` (mã máy), `lexp` (hạn license, epoch giây),
`maxShops`, `usedShops` (số suất cả key đã dùng), `shops` (mã băm các shop máy này đã đăng ký).

## Log

Backend không in log ra terminal. Log nằm trong `LOG_DIR` (mặc định `logs/`), mỗi ngày một file:

- `error.<ngày>.1.log`: từ mức `warn` trở lên (request bị từ chối kèm `errorCode`, lỗi 500 kèm stack, lỗi hệ thống).
- `app.<ngày>.1.log`: mọi log từ mức `LOG_LEVEL`.

Giữ `LOG_RETENTION_DAYS` file gần nhất (mặc định 14). Mỗi dòng là một JSON; không ghi license key, token, `deviceHash`.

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
