from psycopg import connect

SCHEMA = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        telegram_id BIGINT UNIQUE NOT NULL,
        username TEXT,
        first_name TEXT,
        last_name TEXT,
        language_code TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS movies (
        id BIGSERIAL PRIMARY KEY,
        imdb_id TEXT UNIQUE,
        imdb_rank INTEGER UNIQUE,
        title_en TEXT NOT NULL,
        title_fa TEXT,
        release_year INTEGER,
        runtime_minutes INTEGER,
        director TEXT,
        genres TEXT[] NOT NULL DEFAULT '{}',
        imdb_rating NUMERIC(3,1),
        poster_url TEXT,
        overview TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS user_movies (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        movie_id BIGINT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
        watch_status TEXT NOT NULL DEFAULT 'unwatched'
            CHECK (watch_status IN ('unwatched', 'watched', 'watchlist')),
        watched_at DATE,
        final_rating NUMERIC(3,1)
            CHECK (final_rating IS NULL OR (final_rating >= 0 AND final_rating <= 10)),
        personal_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, movie_id)
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_movies_title_en ON movies (LOWER(title_en))",
    "CREATE INDEX IF NOT EXISTS idx_user_movies_user_status ON user_movies (user_id, watch_status)",
]

class Database:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def initialize(self) -> None:
        with connect(self.dsn) as conn:
            for statement in SCHEMA:
                conn.execute(statement)
            conn.commit()

    def upsert_user(self, telegram_id, username, first_name, last_name, language_code) -> None:
        query = """
            INSERT INTO users
                (telegram_id, username, first_name, last_name, language_code)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (telegram_id) DO UPDATE SET
                username = EXCLUDED.username,
                first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                language_code = EXCLUDED.language_code,
                updated_at = NOW()
        """
        with connect(self.dsn) as conn:
            conn.execute(query, (telegram_id, username, first_name, last_name, language_code))
            conn.commit()

    def close(self) -> None:
        return
