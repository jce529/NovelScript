(()=>{
const root=document.getElementById('previewdemo');if(!root)return;
const st=document.createElement('style');st.textContent=`
#previewdemo{background:#fff;color:#15141c;border:1px solid #d9d6ea;border-radius:12px;padding:16px;font-size:14px;line-height:1.55;text-align:left}
#previewdemo h4{font-size:20px;line-height:1.3;margin:0}#previewdemo small{color:#5a5868;font-size:13px}
#previewdemo .tabs{display:inline-flex;background:#f3f3f5;border-radius:10px;padding:3px;margin:14px 0}#previewdemo .tabs span{padding:3px 9px;border-radius:8px}#previewdemo .tabs .on{background:#fff;font-weight:600;box-shadow:0 1px 2px #0002}
#previewdemo p{color:inherit;margin:0 0 14px}#previewdemo .like{display:inline-flex;align-items:center;min-height:44px;border:1px solid #d9d9e0;border-radius:10px;padding:0 14px;font-weight:600}
#previewdemo .pre{border-top:1px solid #e4e4ea;margin-top:18px;padding-top:16px}#previewdemo h5{font-size:16px;margin:0}
#previewdemo .txt{position:relative;margin:12px 0 0;font-size:16px;line-height:1.85;max-height:300px;overflow:hidden}
#previewdemo .txt::after{content:"";position:absolute;inset:auto 0 0;height:110px;background:linear-gradient(#fff0,#fff)}
#previewdemo .go{display:flex;align-items:center;justify-content:center;min-height:48px;background:#4b32f0;color:#fff;border-radius:10px;font-weight:600}`;document.head.append(st);
root.innerHTML=`<h4>달빛 아래 검객</h4><small>무협 · 조회 1,000 · 좋아요 5</small><br><div class="tabs"><span class="on">소개</span><span>회차</span><span>세계관</span></div>
<p>몰락한 무가의 후예가 달빛 아래에서만 발현되는 검술을 되찾아가는 이야기.</p><span class="like">♡ 좋아요 5</span>
<div class="pre"><h5>첫 화 미리보기</h5><small>1화. 그믐밤의 손님</small><div class="txt"><p>그믐밤이었다. 달이 없는 밤에는 검을 뽑지 않는다는 것이 집안의 오래된 규칙이었다.</p><p>"문을 여시오."</p><p>낮은 목소리가 빗장 너머에서 들려왔다. 서윤은 벽에 걸린 검을 올려다보았다. 칼집에는 삼 년 치 먼지가 고스란히 앉아 있었다.</p><p>대답 대신 등불을 껐다. 어둠이 방 안을 채우자, 문밖의 발소리가 하나가 아니라는 것을 알 수 있었다. 셋, 아니 넷이었다.</p></div><span class="go">1화 전체 보기</span></div>`;
})();
