import os
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Float, Date
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime, date
import json

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./stock_site.db")

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Review(Base):
    """复盘记录"""
    __tablename__ = "reviews"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False)          # Markdown
    trade_date = Column(Date, nullable=False)       # 交易日期
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)
    mood = Column(String(20), default="中性")       # 情绪：开心/焦虑/平静/后悔


class Trade(Base):
    """交割单记录"""
    __tablename__ = "trades"

    id = Column(Integer, primary_key=True, index=True)
    stock_code = Column(String(20), nullable=False)    # 股票代码
    stock_name = Column(String(50), nullable=False)    # 股票名称
    trade_type = Column(String(10), nullable=False)    # 买入/卖出
    price = Column(Float, nullable=False)              # 成交价
    volume = Column(Integer, nullable=False)           # 成交量
    amount = Column(Float, nullable=False)             # 成交金额
    trade_date = Column(Date, nullable=False)          # 交易日期
    source = Column(String(50), default="手动导入")     # 导入来源
    created_at = Column(DateTime, default=datetime.now)


class StockWatch(Base):
    """自选股"""
    __tablename__ = "stock_watch"

    id = Column(Integer, primary_key=True, index=True)
    stock_code = Column(String(20), nullable=False, unique=True)
    stock_name = Column(String(50), nullable=False)
    note = Column(String(200), default="")
    added_at = Column(DateTime, default=datetime.now)


class StockWatchGroup(Base):
    """自选股分组"""
    __tablename__ = "stock_watch_groups"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False)       # group name, e.g. "龙头", "观察", "长线"
    sort_order = Column(Integer, default=0)          # display order
    created_at = Column(DateTime, default=datetime.now)


class StockWatchTag(Base):
    """自选股标签（多对多：股票<->分组）"""
    __tablename__ = "stock_watch_tags"

    id = Column(Integer, primary_key=True, index=True)
    stock_code = Column(String(20), nullable=False)   # FK to stock_watch
    group_id = Column(Integer, nullable=False)         # FK to stock_watch_groups


def init_db():
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ---- 数据序列化辅助 ----
def review_to_dict(review):
    return {
        "id": review.id,
        "title": review.title,
        "content": review.content,
        "trade_date": review.trade_date.isoformat(),
        "created_at": review.created_at.isoformat(),
        "updated_at": review.updated_at.isoformat(),
        "mood": review.mood,
    }


def trade_to_dict(trade):
    return {
        "id": trade.id,
        "stock_code": trade.stock_code,
        "stock_name": trade.stock_name,
        "trade_type": trade.trade_type,
        "price": trade.price,
        "volume": trade.volume,
        "amount": trade.amount,
        "trade_date": trade.trade_date.isoformat(),
        "source": trade.source,
        "created_at": trade.created_at.isoformat(),
    }


def find_duplicate_trade(db, stock_code: str, trade_type: str,
                         price: float, volume: int, amount: float,
                         trade_date: date) -> bool:
    """检查是否已存在完全相同的交易记录（防止重复导入）"""
    from sqlalchemy import func
    return db.query(Trade).filter(
        Trade.stock_code == stock_code,
        Trade.trade_type == trade_type,
        func.abs(Trade.price - price) < 0.001,
        Trade.volume == volume,
        func.abs(Trade.amount - amount) < 0.01,
        Trade.trade_date == trade_date,
    ).first() is not None


# ---- 自选股分组/标签序列化 ----
def group_to_dict(g: StockWatchGroup) -> dict:
    return {
        "id": g.id,
        "name": g.name,
        "sort_order": g.sort_order,
        "created_at": g.created_at.isoformat(),
    }


def tag_to_dict(t: StockWatchTag) -> dict:
    return {
        "id": t.id,
        "stock_code": t.stock_code,
        "group_id": t.group_id,
    }
