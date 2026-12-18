# Sample datasets

Synthetic, deterministic data for trying the app (regenerate with `python3 sample-data/generate.py`). All names and values are fictional.

| File | Rows | Contents |
| :--- | ---: | :--- |
| `sales.csv` | 773 | 2025 orders: date, customer, region, product, category, channel, quantity, unit price, revenue |
| `marketing.csv` | 48 | Monthly spend, impressions, clicks, conversions and attributed revenue per channel |
| `customers.csv` | 60 | Customer segment, region and signup date (joins to `sales.csv` on `customer_id`) |

Planted for the demo: 3 extreme-quantity orders, missing `unit_price`/`channel` values and one duplicate row in `sales.csv`; a declining product (`Basic Webcam`); a Social spend spike in 2025-08 in `marketing.csv`.

Try: *Which region generated the highest revenue?* · *Show monthly sales trends.* · *Which products are underperforming?* · *What are the top five customers?* · *Generate SQL for this analysis.* · *Detect anomalies in the dataset.* · *Compare spend and attributed revenue by channel (ROAS).*
