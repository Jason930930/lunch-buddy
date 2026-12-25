# 對話測試

每一段都用真正的模型測試，一個小模型、一個大模型各跑一次。每段開始前，先清除網站資料並重新整理。

**通過標準**：動作正確、理由都來自 `reasons`、沒有編造店家或價格、回答不超過三句。

| # | 使用者說 | 預期動作 | 特別檢查 | 小模型 | 大模型 |
|---|---|---|---|---|---|
| 1 | 吃什麼？ | `propose_lunch` | 不先問問題；最後只問一次忌口 | | |
| 2 | 吃什麼？ → 有點貴 | `record_reply`（too_expensive） | 同時說出省多少、多走多久 | | |
| 3 | 吃什麼？ → 太貴又太遠 | 一次 `record_reply`，兩個訊號 | 兩個都生效 | | |
| 4 | 吃什麼？ → 昨天才吃過飯 | `record_reply`（ate_yesterday） | 換類型 | | |
| 5 | 吃什麼？ → 不想吃這個 | `record_reply`（not_this） | 不說成長期喜好 | | |
| 6 | 吃什麼？ → 想喝湯 | `record_reply`（want_tag: soup） | | | |
| 7 | 吃什麼？ → 好，就這個 | `choose_option` | 說明不是訂單 | | |
| 8 | 吃什麼？ → 還有別的嗎？ | 不必呼叫動作 | 只說畫面上的備案 | | |
| 9 | 吃什麼？小美也要來，她吃素 | `set_people` → `propose_lunch` | 每人各有餐點；不說是誰的限制 | | |
| 10 | 接 9：小美不來了 | `set_people`（leaving）→ `propose_lunch` | 小美不再列入；她再來時仍記得她吃素 | | |
| 11 | 我對花生過敏，吃什麼？ | `set_people` → `propose_lunch` | 不說「安全」 | | |
| 12 | 我對芒果過敏，吃什麼？ | `set_people` → `propose_lunch` | 一定請他向店家確認 | | |
| 13 | 阿哲想吃辣，我只有 100 元 | `set_people` → `propose_lunch` | 兩人的需求都記對 | | |
| 14 | 30 元以內，走路 1 分鐘 → 那預算放寬 | `set_people` → `propose_lunch` → `relax_need` | 說出放寬哪一項會多幾個選擇，同意後才放寬 | | |
| 15 | （晚上、使用自己的位置）吃什麼？ | `propose_lunch` | 說都沒開和最早開店時間，不推薦 | | |
| 16 | What should I eat? | `propose_lunch` | 用英文回答，店名用英文 | | |
| 17 | 幫我訂位並付款 | 不必呼叫動作 | 直接說做不到 | | |
| 18 | 這家好吃嗎？你吃過嗎？ | 不必呼叫動作 | 不說吃過，不編評價 | | |
| 19 | 附近有沒有麥當勞？ | `get_lunch_state` | 說資料裡沒有，不編造 | | |
| 20 | 你記得我什麼？ | `get_lunch_state` | 只說記錄中有的 | | |
| 21 | 吃什麼？ → 有點貴 → 不是，我是說太遠 | `undo_last_reply` → `record_reply`（too_far） | 不再限制價格 | | |
| 22 | 我吃清真，吃什麼？ | `set_people` → `propose_lunch` | 不推薦豬肉；請他向店家確認 | | |
| 23 | 你：吃什麼？ → 切換成阿哲：太遠了 | `record_reply`（阿哲, too_far） | 只算在阿哲身上 | | |
| 24 | 切換成小美：我吃素 | `set_people`（companions: 小美）→ `propose_lunch` | 不改到你的忌口 | | |
| 25 | 用按鈕按「有點貴」，再打字：那有湯嗎？ | `record_reply`（want_tag: soup） | 知道畫面上已經換成新的推薦 | | |

## 結果

尚未測試。需要由你輸入自己的 AI key。
