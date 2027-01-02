/**
 * カードの図柄の索引（ビルド時だけ使い、ブラウザへは送らない）。
 * 図柄は 1 図柄 1 ファイルで、lib/cards/arts/<キー>.ts にある。ツールの本体を使う図柄を作るときは、そのツールのフォルダの
 * card-<キー>.ts に置く（lib から tools を読まないため。今はない）。共有の部品は lib/cards/draw.ts にある。
 * ビルド時（ToolCard・メニュー）と共有の画像を作るスクリプト（scripts/og-image.ts・og-pages.ts）とテストは、この索引から全部を読む。
 * ブラウザはこの索引を読まず、マウスを乗せた図柄のファイルだけを読む（scripts/card-motion.ts）
 */

import * as aa from '@lib/cards/arts/aa';
import * as ab from '@lib/cards/arts/ab';
import * as ac from '@lib/cards/arts/ac';
import * as adp from '@lib/cards/arts/adp';
import * as af from '@lib/cards/arts/af';
import * as ame from '@lib/cards/arts/ame';
import * as arq from '@lib/cards/arts/arq';
import * as bat from '@lib/cards/arts/bat';
import * as bf from '@lib/cards/arts/bf';
import * as bo from '@lib/cards/arts/bo';
import * as bp from '@lib/cards/arts/bp';
import * as bq from '@lib/cards/arts/bq';
import * as bt from '@lib/cards/arts/bt';
import * as bx from '@lib/cards/arts/bx';
import * as cal from '@lib/cards/arts/cal';
import * as cas from '@lib/cards/arts/cas';
import * as cc from '@lib/cards/arts/cc';
import * as cd from '@lib/cards/arts/cd';
import * as cp from '@lib/cards/arts/cp';
import * as cpc from '@lib/cards/arts/cpc';
import * as cpu from '@lib/cards/arts/cpu';
import * as crp from '@lib/cards/arts/crp';
import * as cs from '@lib/cards/arts/cs';
import * as ct from '@lib/cards/arts/ct';
import * as cv from '@lib/cards/arts/cv';
import * as cw from '@lib/cards/arts/cw';
import * as dc from '@lib/cards/arts/dc';
import * as dct from '@lib/cards/arts/dct';
import * as dio from '@lib/cards/arts/dio';
import * as dm from '@lib/cards/arts/dm';
import * as dn from '@lib/cards/arts/dn';
import * as dp from '@lib/cards/arts/dp';
import * as drm from '@lib/cards/arts/drm';
import * as eg from '@lib/cards/arts/eg';
import * as en from '@lib/cards/arts/en';
import * as ep from '@lib/cards/arts/ep';
import * as ev from '@lib/cards/arts/ev';
import * as fd from '@lib/cards/arts/fd';
import * as fet from '@lib/cards/arts/fet';
import * as ff from '@lib/cards/arts/ff';
import * as fi from '@lib/cards/arts/fi';
import * as fir from '@lib/cards/arts/fir';
import * as fk from '@lib/cards/arts/fk';
import * as fl from '@lib/cards/arts/fl';
import * as fm from '@lib/cards/arts/fm';
import * as fr from '@lib/cards/arts/fr';
import * as fy from '@lib/cards/arts/fy';
import * as gb from '@lib/cards/arts/gb';
import * as gif from '@lib/cards/arts/gif';
import * as gl from '@lib/cards/arts/gl';
import * as gm from '@lib/cards/arts/gm';
import * as gp from '@lib/cards/arts/gp';
import * as gsnd from '@lib/cards/arts/gsnd';
import * as gt from '@lib/cards/arts/gt';
import * as gy from '@lib/cards/arts/gy';
import * as hl from '@lib/cards/arts/hl';
import * as hp from '@lib/cards/arts/hp';
import * as htp from '@lib/cards/arts/htp';
import * as hw from '@lib/cards/arts/hw';
import * as i2c from '@lib/cards/arts/i2c';
import * as icv from '@lib/cards/arts/icv';
import * as iir from '@lib/cards/arts/iir';
import * as imp from '@lib/cards/arts/imp';
import * as io from '@lib/cards/arts/io';
import * as ip from '@lib/cards/arts/ip';
import * as ir from '@lib/cards/arts/ir';
import * as is from '@lib/cards/arts/is';
import * as jjy from '@lib/cards/arts/jjy';
import * as jjyd from '@lib/cards/arts/jjyd';
import * as jp from '@lib/cards/arts/jp';
import * as jv from '@lib/cards/arts/jv';
import * as kf from '@lib/cards/arts/kf';
import * as km from '@lib/cards/arts/km';
import * as lap from '@lib/cards/arts/lap';
import * as lb from '@lib/cards/arts/lb';
import * as lcd from '@lib/cards/arts/lcd';
import * as ld from '@lib/cards/arts/ld';
import * as lg from '@lib/cards/arts/lg';
import * as ln from '@lib/cards/arts/ln';
import * as lp from '@lib/cards/arts/lp';
import * as ls from '@lib/cards/arts/ls';
import * as lxg from '@lib/cards/arts/lxg';
import * as mb from '@lib/cards/arts/mb';
import * as mbr from '@lib/cards/arts/mbr';
import * as mbx from '@lib/cards/arts/mbx';
import * as mh from '@lib/cards/arts/mh';
import * as mn from '@lib/cards/arts/mn';
import * as mp3 from '@lib/cards/arts/mp3';
import * as mph from '@lib/cards/arts/mph';
import * as mus from '@lib/cards/arts/mus';
import * as mw from '@lib/cards/arts/mw';
import * as mxd from '@lib/cards/arts/mxd';
import * as nav from '@lib/cards/arts/nav';
import * as nb from '@lib/cards/arts/nb';
import * as nc from '@lib/cards/arts/nc';
import * as nm from '@lib/cards/arts/nm';
import * as nt from '@lib/cards/arts/nt';
import * as nz from '@lib/cards/arts/nz';
import * as oel from '@lib/cards/arts/oel';
import * as og from '@lib/cards/arts/og';
import * as ohm from '@lib/cards/arts/ohm';
import * as os from '@lib/cards/arts/os';
import * as ov from '@lib/cards/arts/ov';
import * as ovs from '@lib/cards/arts/ovs';
import * as owr from '@lib/cards/arts/owr';
import * as pa from '@lib/cards/arts/pa';
import * as pc from '@lib/cards/arts/pc';
import * as pcl from '@lib/cards/arts/pcl';
import * as pcm from '@lib/cards/arts/pcm';
import * as pen from '@lib/cards/arts/pen';
import * as pg from '@lib/cards/arts/pg';
import * as pid from '@lib/cards/arts/pid';
import * as pm from '@lib/cards/arts/pm';
import * as pn from '@lib/cards/arts/pn';
import * as png from '@lib/cards/arts/png';
import * as pol from '@lib/cards/arts/pol';
import * as prl from '@lib/cards/arts/prl';
import * as pt from '@lib/cards/arts/pt';
import * as pwr from '@lib/cards/arts/pwr';
import * as pz from '@lib/cards/arts/pz';
import * as qr from '@lib/cards/arts/qr';
import * as ra from '@lib/cards/arts/ra';
import * as rb from '@lib/cards/arts/rb';
import * as rd from '@lib/cards/arts/rd';
import * as rdc from '@lib/cards/arts/rdc';
import * as rl from '@lib/cards/arts/rl';
import * as rm from '@lib/cards/arts/rm';
import * as rr from '@lib/cards/arts/rr';
import * as rs from '@lib/cards/arts/rs';
import * as rst from '@lib/cards/arts/rst';
import * as rt from '@lib/cards/arts/rt';
import * as rv from '@lib/cards/arts/rv';
import * as rx from '@lib/cards/arts/rx';
import * as rz from '@lib/cards/arts/rz';
import * as sa from '@lib/cards/arts/sa';
import * as sc from '@lib/cards/arts/sc';
import * as sci from '@lib/cards/arts/sci';
import * as se from '@lib/cards/arts/se';
import * as sf from '@lib/cards/arts/sf';
import * as sg from '@lib/cards/arts/sg';
import * as sh from '@lib/cards/arts/sh';
import * as shd from '@lib/cards/arts/shd';
import * as shp from '@lib/cards/arts/shp';
import * as sk from '@lib/cards/arts/sk';
import * as sky from '@lib/cards/arts/sky';
import * as sm from '@lib/cards/arts/sm';
import * as smp from '@lib/cards/arts/smp';
import * as snw from '@lib/cards/arts/snw';
import * as so from '@lib/cards/arts/so';
import * as sp from '@lib/cards/arts/sp';
import * as spi from '@lib/cards/arts/spi';
import * as spk from '@lib/cards/arts/spk';
import * as sq from '@lib/cards/arts/sq';
import * as sr from '@lib/cards/arts/sr';
import * as srk from '@lib/cards/arts/srk';
import * as ss from '@lib/cards/arts/ss';
import * as st from '@lib/cards/arts/st';
import * as sun from '@lib/cards/arts/sun';
import * as svg from '@lib/cards/arts/svg';
import * as tbl from '@lib/cards/arts/tbl';
import * as tc from '@lib/cards/arts/tc';
import * as td from '@lib/cards/arts/td';
import * as te from '@lib/cards/arts/te';
import * as tf from '@lib/cards/arts/tf';
import * as th from '@lib/cards/arts/th';
import * as tm from '@lib/cards/arts/tm';
import * as tn from '@lib/cards/arts/tn';
import * as tp from '@lib/cards/arts/tp';
import * as tpn from '@lib/cards/arts/tpn';
import * as tst from '@lib/cards/arts/tst';
import * as tu from '@lib/cards/arts/tu';
import * as tv from '@lib/cards/arts/tv';
import * as uar from '@lib/cards/arts/uar';
import * as uv from '@lib/cards/arts/uv';
import * as vc from '@lib/cards/arts/vc';
import * as vn from '@lib/cards/arts/vn';
import * as vo from '@lib/cards/arts/vo';
import * as vv from '@lib/cards/arts/vv';
import * as wb from '@lib/cards/arts/wb';
import * as wd from '@lib/cards/arts/wd';
import * as wf from '@lib/cards/arts/wf';
import * as wh from '@lib/cards/arts/wh';
import * as wi from '@lib/cards/arts/wi';
import * as wv from '@lib/cards/arts/wv';
import * as xo from '@lib/cards/arts/xo';
import * as xy from '@lib/cards/arts/xy';
import * as zt from '@lib/cards/arts/zt';
import type { Art, ArtModule } from '@lib/cards/draw';

const ARTS = {
  sq,
  rr,
  pid,
  ip,
  kf,
  bo,
  bp,
  bq,
  iir,
  jjy,
  jjyd,
  qr,
  fi,
  fir,
  pz,
  zt,
  cal,
  cc,
  os,
  sp,
  fm,
  fy,
  dp,
  nz,
  gsnd,
  gt,
  gy,
  eg,
  pn,
  pa,
  vn,
  tp,
  pc,
  jp,
  io,
  icv,
  dm,
  rz,
  png,
  rs,
  rt,
  crp,
  sh,
  shd,
  gif,
  so,
  gm,
  hw,
  ls,
  hp,
  bt,
  dc,
  ra,
  sg,
  rb,
  lp,
  ep,
  rx,
  og,
  en,
  ln,
  af,
  hl,
  fk,
  se,
  mn,
  td,
  nb,
  jv,
  st,
  svg,
  tu,
  wv,
  lap,
  smp,
  ovs,
  pcm,
  adp,
  sa,
  shp,
  vv,
  sun,
  imp,
  mp3,
  wd,
  cv,
  tm,
  mb,
  mh,
  bf,
  rv,
  th,
  ff,
  dct,
  mxd,
  nc,
  i2c,
  lg,
  sm,
  km,
  rl,
  cpc,
  rst,
  cpu,
  xo,
  ct,
  spi,
  sf,
  gb,
  wh,
  cp,
  pcl,
  pol,
  prl,
  wb,
  nm,
  nt,
  pm,
  aa,
  tf,
  ss,
  pt,
  cs,
  rm,
  fr,
  ame,
  tv,
  ir,
  sky,
  snw,
  cw,
  ov,
  wf,
  lb,
  lcd,
  ld,
  bx,
  fd,
  pg,
  dn,
  ac,
  rd,
  te,
  fl,
  cd,
  mbx,
  sr,
  sk,
  wi,
  tc,
  htp,
  ev,
  xy,
  tn,
  is,
  sc,
  nav,
  gp,
  gl,
  vc,
  bat,
  spk,
  mph,
  ab,
  cas,
  sci,
  vo,
  mbr,
  lxg,
  pwr,
  mw,
  mus,
  uar,
  tbl,
  drm,
  pen,
  dio,
  rdc,
  uv,
  ohm,
  owr,
  srk,
  tpn,
  tst,
  fet,
  oel,
  arq,
} satisfies Record<string, ArtModule>;

/** 図柄のキー（data/tools.ts の ic） */
export type ArtKey = keyof typeof ARTS;
const entries = Object.entries(ARTS) as [string, ArtModule][];
/** キーを文字列で引くとき用。ビルド時にキーを確かめるときは ArtKey */
export const ART: Record<string, Art> = Object.fromEntries(entries.map(([k, m]) => [k, m.art]));
/** 図柄の 1 周 [s]（各図柄の loop） */
export const LOOP: Record<string, number> = Object.fromEntries(entries.map(([k, m]) => [k, m.loop]));

/** 止まっているときの図柄（ビルド時に HTML へ出す） */
export const artAt = (key: ArtKey): string => ARTS[key].art(0);
