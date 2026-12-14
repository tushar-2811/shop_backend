# Shop backend

A small Node.js and TypeScript API that stores products in `data/products.json`.
The API reads that file for each request and writes changes back to it.

## Run

```sh
npm install
npm run dev
```

The server listens on port `3000` by default. Set `PORT` to use another port.
For a compiled run, use `npm run build` followed by `npm start`.

## Endpoints

All request and response bodies use JSON.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Check whether the server is healthy |
| `GET` | `/api/products` | Read all products |
| `POST` | `/api/products` | Create a product |
| `GET` | `/api/products/:id` | Read one product |
| `PATCH` | `/api/products/:id` | Update one or more product fields |

`GET /health` returns `{"healthy":true,"version":"1.0.0"}` with HTTP 200 when
the server is healthy. The version matches the package version.

Create and update accept `name` (non-empty string), `price` (non-negative
number), `description` (string), and `stock` (non-negative integer). For
creation, `description` defaults to an empty string and `stock` defaults to
zero. Updates change only the fields included in the request body.

Example create request:

```sh
curl -X POST http://localhost:3000/api/products \
  -H 'Content-Type: application/json' \
  -d '{"name":"T-shirt","price":19.99,"stock":12}'
```
