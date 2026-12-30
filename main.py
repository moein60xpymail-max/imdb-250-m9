import logging
import os
from telegram import Update, ReplyKeyboardMarkup, KeyboardButton
from telegram.ext import Application, CommandHandler, MessageHandler, ContextTypes, filters

from database import Database

logging.basicConfig(
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
)
logger = logging.getLogger("imdb250m9")

TOKEN = os.getenv("BOT_TOKEN")
DATABASE_URL = os.getenv("DATABASE_URL")

if not TOKEN:
    raise RuntimeError("BOT_TOKEN environment variable is missing.")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL environment variable is missing.")

db = Database(DATABASE_URL)

MAIN_KEYBOARD = ReplyKeyboardMarkup(
    [
        [KeyboardButton("🎬 فیلم‌های IMDb 250"), KeyboardButton("🔎 جست‌وجوی فیلم")],
        [KeyboardButton("📊 آمار من"), KeyboardButton("⚙️ تنظیمات")],
    ],
    resize_keyboard=True,
)

WELCOME = (
    "🎬 به IMDb 250 M9 خوش آمدی!\n\n"
    "اینجا می‌توانی فیلم‌های فهرست IMDb Top 250 را مدیریت کنی، "
    "وضعیت تماشا و امتیازهای شخصی‌ات را ثبت کنی.\n\n"
    "نسخه فعلی در حال راه‌اندازی است؛ امکانات در فازهای بعدی اضافه می‌شوند."
)

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    if user is None:
        return
    try:
        db.upsert_user(
            telegram_id=user.id,
            username=user.username,
            first_name=user.first_name,
            last_name=user.last_name,
            language_code=user.language_code,
        )
        await update.message.reply_text(WELCOME, reply_markup=MAIN_KEYBOARD)
    except Exception:
        logger.exception("Could not register user")
        await update.message.reply_text(
            "اتصال به پایگاه داده با مشکل مواجه شد. لطفاً کمی بعد دوباره تلاش کن."
        )

async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "راهنمای IMDb 250 M9\n\n"
        "/start — شروع و ثبت حساب\n"
        "/help — راهنما\n\n"
        "اطلاعات هر کاربر جداگانه ذخیره می‌شود."
    )

async def menu_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    text = (update.message.text or "").strip()
    if text == "🎬 فیلم‌های IMDb 250":
        await update.message.reply_text("فهرست فیلم‌ها در مرحله بعد به بات متصل می‌شود.")
    elif text == "🔎 جست‌وجوی فیلم":
        await update.message.reply_text("قابلیت جست‌وجو در فاز مدیریت فیلم‌ها فعال خواهد شد.")
    elif text == "📊 آمار من":
        await update.message.reply_text("هنوز فیلمی برای حساب تو ثبت نشده است.")
    elif text == "⚙️ تنظیمات":
        await update.message.reply_text("تنظیمات حساب در نسخه‌های بعدی اضافه می‌شود.")
    else:
        await update.message.reply_text(
            "از دکمه‌های منو استفاده کن یا /help را بزن.",
            reply_markup=MAIN_KEYBOARD,
        )

async def post_init(application: Application) -> None:
    db.initialize()
    logger.info("Database schema is ready.")

async def post_shutdown(application: Application) -> None:
    db.close()

def main() -> None:
    application = (
        Application.builder()
        .token(TOKEN)
        .post_init(post_init)
        .post_shutdown(post_shutdown)
        .build()
    )
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, menu_handler))
    logger.info("IMDb 250 M9 bot is starting...")
    application.run_polling(drop_pending_updates=False)

if __name__ == "__main__":
    main()
