# Loading Bay

Runs a warehouse from the order to the signature: stock by place and batch, picking by phone, packing by scale, loading by scan, delivery with proof. In English and Bangla.

![The board: which truck leaves when, how far it is, and whether it will be ready](docs/board.webp)

## What it does

- **Trucks first.** Orders go on a run with a departure time. The board predicts from the pace of the last walks when each truck will be ready.
- **Shortest walks.** Releasing a truck promises the stock, sends refills ahead, puts orders together on carts, and finds the shortest walk for each cart. Not a good one: the shortest there is.
- **Picking by phone.** One place at a time: rack, item, tote, quantity. A wrong scan is refused with a low beep. Works with hand scanners, the phone's camera where the browser can read barcodes, or the keyboard.
- **When the rack is emptier than the books.** The rest is fetched elsewhere, the place is counted by two people, and what is nowhere becomes a backorder.
- **Packing.** Each piece is scanned into the box, a box size is suggested, and the scale has to agree with the contents. Labels with barcodes are printed.
- **Loading.** The last stop goes in first. A parcel for another truck is refused.
- **Delivery.** The driver's phone lists the stops, takes the signature, or brings the goods back into stock.
- **Incoming goods, refills, counting.** With batches and expiry dates. What expires first leaves first, and one look shows who received a batch.
- **Open to other systems.** Orders come in by hand, as a table, or over an API.

![A run with its stops and walks](docs/run.webp)

| Picking | The driver | All racks, in Bangla |
|---|---|---|
| <img src="docs/pick.webp" width="200"> | <img src="docs/drive.webp" width="200"> | ![](docs/map-bangla-dark.webp) |

## Decisions worth knowing about

- **The walk is solved exactly.** In a hall of parallel aisles, the travelling salesman problem can be solved aisle by aisle with seven states ([Ratliff and Rosenthal, 1983](https://doi.org/10.1287/opre.31.3.507)). It takes the same small effort for sixty places as for six. A test compares it with trying every order, for 400 random carts. In the invented demo the walks are 13% shorter than up one aisle and down the next. A real gain depends on the hall and the orders. Which orders share a cart is a good guess, not an optimum.
- **Nothing is promised twice.** Releasing locks the items in a fixed order. A test releases two trucks at the same moment for the same last pieces.
- **Movements are only added.** The database refuses to change or delete a row in the movement table and the log.
- **Rules live in the services.** Screens, table import and API go through the same functions, each in one transaction. A double tap picks once.
- **Messages are data.** Errors and log entries are stored as a sentence with its values and written in the reader's language. A test fails if a sentence lacks its Bangla.
- **The demo is not faked.** Two weeks of work run through the same services the app uses.

Next.js 16, React 19, TypeScript, PostgreSQL, Drizzle. No component library.

## Try it

You need [Docker](https://www.docker.com/products/docker-desktop/).

```
git clone https://github.com/tahasinx/loading-bay
cd loading-bay
docker compose up --build
```

Open http://localhost:3000 and choose a role. Nobody needs a scanner: the demo offers the right code under each scan field. The demo's trucks are set around the moment it was started. To set them anew: `docker compose run --rm setup npm run db:seed -- --reset`

## Run it for real

Put this in a file named `.env` next to `compose.yaml` and start it the same way:

```
DEMO_MODE=false
INSECURE_COOKIES=false
APP_SECRET=...            # openssl rand -hex 32
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=...
```

Put a proxy with HTTPS in front, change the database password in `compose.yaml`, and back up the `data` volume. Then set the size of the racks in the settings, print the labels, add items, and take in the stock as a delivery.

## API

Make a key in the settings and send it as `Authorization: Bearer lb_...`.

```
curl https://.../api/v1/orders -H "Authorization: Bearer lb_..." -H "Content-Type: application/json" \
  -d '{"reference": "WEB-1", "customer": {"name": "Corner Shop", "address": "1 Lake Road"}, "lines": [{"sku": "TEA-04", "quantity": 3}]}'
```

| | |
|---|---|
| `POST /api/v1/orders` | Takes in an order. The same reference is refused a second time |
| `GET /api/v1/orders/{number or reference}` | State, truck, parcels, batches, who signed |
| `GET /api/v1/stock` | What is there, what is ordered, what is free |

## Develop

Needs Node 22 and PostgreSQL.

```
npm install
cp .env.example .env      # fill in DATABASE_URL and APP_SECRET, and DEMO_MODE=true
npm run db:migrate && npm run db:seed
npm run dev
```

```
DATABASE_URL=postgres://.../bay_test npm test      # erases that database
npm run build && npm run e2e                       # erases it too
```

## Limits

One building with one block of parallel aisles per installation, and times on the clock of Dhaka. Phones need a connection. The weight comes from typing it in, not from a scale by cable. Stops are put in order by a person, because the app knows no road map. Items are counted in pieces, without cartons or pallets as units.

## Licence

Copyright (c) 2026 Tahasin Islam. All rights reserved. See [LICENSE](LICENSE).
