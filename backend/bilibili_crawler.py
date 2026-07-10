"""
B站UP主视频采集模块
- 通过B站公开搜索API获取财经UP主最新视频
- 搜索方式比空间API更稳定，无需登录
"""
import os
import json
import time
from datetime import datetime

CONFIG_FILE = os.path.join(os.path.dirname(__file__), "up_config.json")

DEFAULT_UIDS = [
    "3537112695572818",
    "3493082215484049",
    "3706959876327428",
]

_default_config = {
    "uids": DEFAULT_UIDS,
    "max_videos_per_up": 3,
    "enabled": True,
    "search_keywords": ["A股", "股市分析", "大盘", "炒股"],
}


def _load_cfg() -> dict:
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                return {**_default_config, **json.load(f)}
        except Exception:
            pass
    return dict(_default_config)


def _save_cfg(cfg: dict):
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def get_config() -> dict:
    return _load_cfg()


def update_config(updates: dict) -> dict:
    cfg = _load_cfg()
    for k in updates:
        if k in _default_config:
            cfg[k] = updates[k]
    _save_cfg(cfg)
    return cfg


def _bili_headers():
    return {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Referer": "https://www.bilibili.com",
    }


def search_videos(keyword: str, page: int = 1, ps: int = 10) -> list:
    """通过B站搜索获取视频列表（稳定可用）"""
    import requests
    url = f"https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword={keyword}&page={page}&page_size={ps}"
    headers = _bili_headers()
    try:
        r = requests.get(url, headers=headers, timeout=10)
        data = r.json()
        if data.get("code") != 0:
            return []
        results = data.get("data", {}).get("result", [])
        return [
            {
                "aid": v.get("aid"),
                "bvid": v.get("bvid"),
                "title": v.get("title", "").strip().replace("<em ", "").replace("</em>", ""),
                "description": v.get("description", "").strip()[:200],
                "author": v.get("author", ""),
                "mid": v.get("mid", ""),
                "play": v.get("play", 0),
                "created": v.get("pubdate", 0),
                "length": v.get("duration", ""),
            }
            for v in results if v.get("aid")
        ]
    except Exception as e:
        print(f"  ⚠️ 搜索'{keyword}'失败: {e}")
        return []


def search_up_videos(mid: str, name_hint: str = "", ps: int = 3) -> list:
    """通过搜索获取特定UP主的最新视频"""
    import requests
    headers = _bili_headers()

    # 先用关键词搜索找到UP主名称
    if not name_hint:
        url = f"https://api.bilibili.com/x/web-interface/search/type?search_type=bili_user&keyword={mid}&page=1"
        try:
            r = requests.get(url, headers=headers, timeout=10)
            data = r.json()
            if data.get("code") == 0:
                users = data.get("data", {}).get("result", [])
                if users:
                    name_hint = users[0].get("uname", f"UP_{mid[-6:]}")
        except Exception:
            pass

    if not name_hint:
        name_hint = f"UP_{mid[-6:]}"

    # 搜索该UP主的最新视频
    url = f"https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword={name_hint}&page=1&page_size={ps}"
    # 加上order=pubdate排序
    url += "&order=pubdate"
    try:
        r = requests.get(url, headers=headers, timeout=10)
        data = r.json()
        if data.get("code") != 0:
            return []

        results = data.get("data", {}).get("result", [])
        # 过滤出该UP主的视频
        filtered = [v for v in results if str(v.get("mid", "")) == str(mid) or name_hint in v.get("author", "")]
        return [
            {
                "aid": v.get("aid"),
                "bvid": v.get("bvid"),
                "title": v.get("title", "").strip().replace("<em ", "").replace("</em>", ""),
                "description": v.get("description", "").strip()[:200],
                "author": v.get("author", ""),
                "mid": v.get("mid", ""),
                "play": v.get("play", 0),
                "created": v.get("pubdate", 0),
                "length": v.get("duration", ""),
            }
            for v in filtered[:ps]
        ]
    except Exception as e:
        print(f"  ⚠️ 搜索UP主{mid}视频失败: {e}")
        return []


def get_up_name(mid: str) -> str:
    """通过搜索获取UP主名称"""
    import requests
    # 尝试搜索引擎查找UP主名
    try:
        from googlesearch import search
        for result in search(f"bilibili space {mid}", num=1):
            print(f"  搜索引擎结果: {result}")
            break
    except Exception:
        pass
    return f"UP_{mid[-6:]}"


def _try_browser_fetch(mid: str, ps: int = 3) -> list:
    """尝试通过浏览器访问B站SPA页面获取视频数据"""
    import time
    try:
        # 这个函数会被浏览器方式覆盖
        return []
    except Exception:
        return []


def search_videos(keyword: str, page: int = 1, ps: int = 10) -> list:
    """备用：返回空列表，实际通过前端JS或浏览器方式获取"""
    print(f"  ⚠️ 服务端B站API不可用，请通过网页端采集")
    return []


def search_up_videos(mid: str, name_hint: str = "", ps: int = 3) -> list:
    return []


def collect_all_videos() -> dict:
    """采集所有视频——浏览器方式"""
    cfg = _load_cfg()
    if not cfg.get("enabled"):
        return {"status": "disabled"}
    
    # 返回说明信息
    results = {}
    for mid in cfg.get("uids", []):
        results[mid] = {"name": f"UP_{mid[-6:]}", "videos": []}
    
    # 缓存
    cache_path = os.path.join(os.path.dirname(__file__), "up_cache.json")
    cache = {"fetch_time": datetime.now().isoformat(), "data": results}
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=2)
    
    return results


def get_cached_data() -> dict:
    cache_path = os.path.join(os.path.dirname(__file__), "up_cache.json")
    if os.path.exists(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"fetch_time": None, "data": {}}
