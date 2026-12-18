"""Generate the synthetic sample datasets (deterministic; re-run to regenerate).

All names and values are synthetic. Planted issues for the demo:
- sales.csv: 3 extreme order outliers, missing unit_price/channel values, one duplicate row,
  and an underperforming product ("Basic Webcam") with a declining trend.
- marketing.csv: a Social spend spike in 2025-08 without matching conversions.
"""

from __future__ import annotations

import csv
import random
from datetime import date, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parent
rng = random.Random(42)

REGIONS = {"North": 1.0, "South": 0.8, "East": 1.15, "West": 1.35}
CHANNELS = ["Online", "Retail", "Partner"]
PRODUCTS = [
    ("Laptop Pro 14", "Electronics", 1299.0),
    ("Wireless Mouse", "Accessories", 29.0),
    ("4K Monitor", "Electronics", 449.0),
    ("Standing Desk", "Furniture", 599.0),
    ("Ergonomic Chair", "Furniture", 349.0),
    ("USB-C Hub", "Accessories", 59.0),
    ("Noise-Cancel Headset", "Audio", 199.0),
    ("Basic Webcam", "Accessories", 49.0),
]
SEGMENTS = ["Enterprise", "SMB", "Consumer"]


def customers() -> list[dict[str, object]]:
    rows = []
    for i in range(1, 61):
        rows.append(
            {
                "customer_id": f"C{i:03d}",
                "customer_name": f"Customer {i:03d}",
                "segment": rng.choices(SEGMENTS, weights=[2, 3, 5])[0],
                "region": rng.choice(list(REGIONS)),
                "signup_date": (date(2023, 1, 1) + timedelta(days=rng.randint(0, 700))).isoformat(),
            }
        )
    return rows


def sales(customer_rows: list[dict[str, object]]) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    # A few heavy buyers make "top five customers" meaningful.
    weights = [6 if i < 5 else 1 for i in range(len(customer_rows))]
    order_id = 10000
    for month in range(1, 13):
        seasonal = 1.0 + 0.35 * (month in (11, 12)) + 0.03 * month
        for _ in range(int(55 * seasonal)):
            order_id += 1
            customer = rng.choices(customer_rows, weights=weights)[0]
            region = str(customer["region"])
            name, category, price = rng.choice(PRODUCTS)
            if name == "Basic Webcam" and rng.random() < month / 14:
                continue  # demand fades through the year: underperforming product
            quantity = max(1, int(rng.gauss(3, 1.5) * REGIONS[region]))
            unit_price = round(price * rng.uniform(0.9, 1.05), 2)
            day = date(2025, month, rng.randint(1, 28))
            rows.append(
                {
                    "order_id": order_id,
                    "order_date": day.isoformat(),
                    "customer_id": customer["customer_id"],
                    "region": region,
                    "product": name,
                    "category": category,
                    "channel": rng.choices(CHANNELS, weights=[5, 3, 2])[0],
                    "quantity": quantity,
                    "unit_price": unit_price,
                    "revenue": round(quantity * unit_price, 2),
                }
            )
    for index in (40, 260, 515):  # extreme outliers
        rows[index]["quantity"] = 250
        rows[index]["revenue"] = round(250 * float(rows[index]["unit_price"]), 2)
    for index in (12, 99, 301, 444):  # missing values
        rows[index]["unit_price"] = ""
    for index in (77, 388):
        rows[index]["channel"] = ""
    rows.insert(150, dict(rows[149]))  # duplicate row
    return rows


def marketing() -> list[dict[str, object]]:
    rows = []
    base = {"Search": 9000, "Social": 6000, "Email": 1500, "Affiliate": 3000}
    roas = {"Search": 4.2, "Social": 2.4, "Email": 7.5, "Affiliate": 3.1}
    for month in range(1, 13):
        for channel, spend in base.items():
            spend_value = spend * rng.uniform(0.85, 1.2) * (1.3 if month in (11, 12) else 1.0)
            revenue = spend_value * roas[channel] * rng.uniform(0.85, 1.15)
            if channel == "Social" and month == 8:
                spend_value *= 4.5  # spend spike without matching return
            clicks = int(spend_value / rng.uniform(0.8, 1.6))
            rows.append(
                {
                    "month": f"2025-{month:02d}-01",
                    "channel": channel,
                    "spend": round(spend_value, 2),
                    "impressions": clicks * rng.randint(18, 30),
                    "clicks": clicks,
                    "conversions": int(clicks * rng.uniform(0.02, 0.05)),
                    "attributed_revenue": round(revenue, 2),
                }
            )
    return rows


def write(name: str, rows: list[dict[str, object]]) -> None:
    with (OUT / name).open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(f"{name}: {len(rows)} rows")


if __name__ == "__main__":
    customer_rows = customers()
    write("customers.csv", customer_rows)
    write("sales.csv", sales(customer_rows))
    write("marketing.csv", marketing())
