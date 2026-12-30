# IMDb 250 M9

Telegram bot for tracking personal progress and ratings across IMDb Top 250.

## Runtime
- Python 3.13
- python-telegram-bot 21.10
- PostgreSQL

## Run
```bash
python main.py
```

## Environment variables
- `BOT_TOKEN`: Telegram bot token; configure only in Runflare.
- `DATABASE_URL`: PostgreSQL connection string; configure in Runflare.
- `LOG_LEVEL`: optional, defaults to `INFO`.

The shared movie catalogue is separate from each user's private watch status, ratings, and notes.
The 250 movie records will be imported from a verified source in a later step.
