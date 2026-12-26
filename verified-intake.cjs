'use strict';const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');const entries=[
  {
    "title": "Primetime",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://a24films.com/films/primetime",
    "provider": "A24",
    "originalTitle": "Primetime",
    "synopsis": "В 2006 году телеведущий Крис Хансен стремится сделать карьерный прорыв с помощью резонансного шоу. Рискованная операция ставит под вопрос границы публичного правосудия."
  },
  {
    "title": "Военная машина",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://www.netflix.com/tudum/war-machine",
    "provider": "Netflix",
    "originalTitle": "War Machine",
    "facts": {"durationMinutes":109},
    "factsSource":"https://www.netflix.com/tudum/articles/war-machine-release-date",
    "posterCandidate":{"page":"https://www.movieinsider.com/posters/963728","image":"https://s.movieinsider.com/images/p/963728_m1772748715.jpg","credit":"Movie Insider / Netflix"},
    "synopsis": "Во время заключительного испытания армейских рейнджеров боевой инженер и его отряд сталкиваются с неизвестной смертоносной машиной."
  },
  {
    "title": "Бумажный тигр",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://www.festival-cannes.com/en/f/paper-tiger/",
    "provider": "Festival de Cannes",
    "originalTitle": "Paper Tiger",
    "facts": {"country":"США","durationMinutes":115},
    "posterCandidate": {"page":"https://www.impawards.com/2026/paper_tiger_xxlg.html","image":"https://www.impawards.com/2026/posters/paper_tiger_xxlg.jpg","credit":"IMP Awards / NEON"},
    "synopsis": "Два брата ввязываются в сомнительную сделку. Столкновение с преступным миром Нью-Йорка ставит под угрозу их семьи и отношения."
  },
  {
    "title": "Как ограбить банк",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://www.sonypictures.de/filme/how-to-rob-a-bank",
    "provider": "Sony Pictures",
    "originalTitle": "How to Rob a Bank",
    "synopsis": "Группа молодых грабителей транслирует преступления в интернете. Популярность привлекает внимание агента ФБР и специалистки по программированию.",
    "poster": {
      "file": "how-to-rob-a-bank-official.jpg",
      "page": "https://www.sonypictures.de/filme/how-to-rob-a-bank",
      "image": "https://www.sonypictures.de/sites/germany/files/2026-06/HTRB_Teaserplakat_1SHT_GER_Online_1400.jpg",
      "credit": "Sony Pictures · персональный кэш"
    }
  },
  {
    "title": "Мэдден",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://www.aboutamazon.com/news/entertainment/madden-movie-nicolas-cage-prime-video",
    "provider": "Amazon MGM Studios",
    "originalTitle": "Madden",
    "synopsis": "История Джона Мэддена: от победы в Супербоуле вместе с командой Raiders до карьеры спортивного комментатора и создания знаменитой серии видеоигр."
  },
  {
    "title": "До последнего грамма",
    "year": 2026,
    "kind": "Фильм",
    "source": "https://www.capelight.de/the-weight",
    "provider": "capelight pictures",
    "originalTitle": "The Weight",
    "synopsis": "Орегон, 1933 год. Заключённому обещают свободу в обмен на опасную перевозку золота через дикую местность. Он рискует всем ради встречи с дочерью."
  }
];
function apply(db,posterDir,nativeImage,intake){const s=db.load();if(!s)return s;let changed=false;const created=[];try{for(const e of entries){const matches=s.items.filter(x=>x.title===e.title&&Number(x.year)===e.year&&x.kind===e.kind);if(matches.length!==1)continue;const x=matches[0];if(!x.synopsis&&!x.description){x.synopsis=e.synopsis;x.synopsisProvenance={provider:e.provider,url:e.source,checkedAt:'2026-11-24'};changed=true}if(!x.originalTitle){x.originalTitle=e.originalTitle;changed=true}if(e.facts){for(const [k,v] of Object.entries(e.facts)){if(x[k]===undefined||x[k]===null||x[k]===''){x[k]=v;x.factsProvenance={...x.factsProvenance,[k]:{provider:e.provider,url:e.factsSource||e.source,checkedAt:'2026-11-25'}};changed=true}}}if(e.posterCandidate&&!x.posterCandidate&&!x.poster&&!x.posterDismissed){x.posterCandidate=e.posterCandidate;changed=true}if(!e.poster||x.poster||x.posterDismissed)continue;const f=path.join(intake,e.poster.file);if(!fs.existsSync(f)||fs.statSync(f).size>12e6)continue;const im=nativeImage.createFromPath(f);if(im.isEmpty())continue;const {width,height}=im.getSize();if(width*height>25e6||width/height>.95||width<100||height<100)continue;const scale=Math.min(1,480/width,720/height);const jpeg=im.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(85);if(jpeg.length>500000)continue;const id=randomUUID(),dest=path.join(posterDir,id+'.jpg');fs.writeFileSync(dest,jpeg,{flag:'wx'});created.push(dest);x.poster={id,source:e.poster.credit,sourcePage:e.poster.page,imageUrl:e.poster.image,importedAt:new Date().toISOString(),personalOnly:true};changed=true}return changed?db.save(s,s.revision):s}catch(e){for(const f of created)try{fs.unlinkSync(f)}catch{}throw e}}
module.exports={entries,apply};