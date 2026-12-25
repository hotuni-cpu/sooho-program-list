# 악보 뷰어에 추가한 녹음 음색

## 보컬 육성 6종

Wilkins, J., Seetharaman, P., Wahl, A., & Pardo, B. (2018). VocalSet: A Singing Voice Dataset. Proceedings of the 19th International Society for Music Information Retrieval Conference (ISMIR 2018).

- [VocalSet 데이터셋](https://doi.org/10.5281/zenodo.1442513) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- [사용한 원본 녹음 사본](https://github.com/mblackman/vocalset-vowel-voicebanks/tree/c48ab544e94e9788fec11be52b365026bb4a017c/source/vocalset)
- 여성 f5와 남성 m1의 long_straight 녹음에서 각 모음 a, u, i에 해당하는 WAV를 사용했습니다. 목소리별로 세 음역을 잘라 시작과 끝을 다듬고 음량과 음높이를 맞췄습니다. 긴 음을 유지하도록 반복 구간을 연결했습니다. 악보의 멜로디를 모음으로 연주합니다.
- SF3 뱅크 6과 7에 각각 프로그램 52, 53, 54로 추가했습니다. 새 샘플은 모노 24 kHz Vorbis로 변환했습니다. 원저자나 연주자가 이 프로그램을 보증한다는 의미는 없습니다.

## 드럼 낱개 20종 (뷰어 내장, 2026-12-25 부터 고르는 칸에는 없음)

[Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) · Versilian Studios & Karoryfer Samples · 연주 Austin McMahon · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

[중간 거리 마이크 녹음](https://github.com/sfzinstruments/virtuosity_drums/tree/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/Samples/mid)을 잘라 음량과 끝부분을 다듬고 모노 24 kHz Vorbis로 변환했습니다. 중간 탐 2종은 높은 탐과 낮은 탐의 다른 타격 녹음에서 음높이를 조절했습니다. 92번 파일은 90번 킥을 약하게 칠 때 쓰는 추가 녹음입니다. 아래 번호는 샘플 관리용이며 악보 기호 번호와 별개입니다.

- 90　`kick/mid_kick_snon_vl4_rr1.flac`
- 91　`kick/mid_kick_snoff_vl4_rr1.flac`
- 92　`kick/mid_kick_snon_vl2_rr1.flac`
- 93　`snare/mid_snare_center_vl13.flac`
- 94　`snare/mid_snare_muted_vl9.flac`
- 95　`snare/mid_snare_rimshot_vl9.flac`
- 96　`snare/mid_snare_crossstick_vl12.flac`
- 98　`hh/mid_hh_closed_vl4_rr1.flac`
- 99　`hh/mid_hh_half_vl3_rr1.flac`
- 100　`hh/mid_hh_open_vl3_rr1.flac`
- 101　`hh/mid_hh_pedal_vl3_rr1.flac`
- 102　`htom/mid_htom_center_vl13.flac`
- 103　`htom/mid_htom_offcenter_vl9.flac`
- 104　`ltom/mid_ltom_center_vl13.flac`
- 105　`ltom/mid_ltom_muted_vl12.flac`
- 106　`crash/mid_crash_crash_vl3_rr1.flac`
- 107　`crash/mid_crash_sizzle_vl3_rr1.flac`
- 108　`ride/mid_ride_ride_vl3_rr1.flac`
- 109　`ride/mid_ride_bell_vl3_rr1.flac`
- 112　`htom/mid_htom_center_vl9.flac`
- 113　`ltom/mid_ltom_offcenter_vl9.flac`

## 드럼 세트 01–20 (drum-sets/)

2026-12-25 부터 쓰는 세트입니다. 원본 녹음을 골라 자르고(시작의 빈 곳·아주 낮은 울림 정리, 자리별 크기 맞춤) 모노 32 kHz Vorbis 로 바꿔 작은 SF3 로 묶었습니다. 이름은 이 뷰어에서 붙인 것이고, 원저작자가 이 프로그램을 보증한다는 뜻이 아닙니다.
CC BY-SA 녹음으로 만든 파일(06, 11–16)은 그 파일도 같은 허락(CC BY-SA)을 따릅니다. 탬버린·카우벨 같은 보조 타악기는 뷰어에 들어 있던 기본 드럼 소리입니다.
뱅크 128 프로그램 81~100, 고른 번호(kit) 21~40. 만드는 법: tools/drum-sets/build.py

- **01 재즈 콤보** — [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) · Versilian Studios & Karoryfer Samples · 연주 Austin McMahon · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- **02 빅 러스티 · 24인치 킥** — [Big Rusty Drums](https://github.com/sfzinstruments/karoryfer.big-rusty-drums) · Karoryfer Samples · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- **03 1973 빈티지** — [Gogodze Phu Vol II](https://github.com/sfzinstruments/karoryfer.gogodze-phu-vol-ii) · Karoryfer Lecolds · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (크래시·라이드는 원본에 없어 01 의 녹음)
- **04 브러시 드럼** — [Swirly Drums](https://github.com/sfzinstruments/karoryfer.swirly-drums) · Karoryfer Samples · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- **05 거친 클럽** — [Unruly Drums](https://github.com/sfzinstruments/karoryfer.unruly-drums) · Karoryfer Samples · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- **06 차고 어쿠스틱** — [Salamander Drumkit](https://github.com/studiorack/salamander-drumkit) · Alexander Holm (rytmenpinne) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- **07 스튜디오 어쿠스틱** — [DRSKit](https://github.com/sfzinstruments/DrumGizmo.DRSKit) · DrumGizmo 팀, 드럼 Jes Eiler, SFZ kinwie · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **08 메탈 · 타마** — [MuldjordKit](https://github.com/sfzinstruments/DrumGizmo.MuldjordKit) · Lars Muldjord (DrumGizmo), SFZ kinwie · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (사이드스틱은 01 의 녹음)
- **09 네이키드 록** — [Naked Drums](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums) · Wilkinson Audio, SFZ kinwie · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **10 클래식 스튜디오** — [The Open Source Drumkit](https://github.com/crabacus/the-open-source-drumkit) · Real Music Media · 퍼블릭 도메인으로 공개된 것으로 [알려짐](https://collab.0x20.eu/s/floss-drum-kits) (저장소에 허락 문서는 없음)
- **11 소노르 포스** — [Sam's Sonor](https://github.com/sfzinstruments/SamsSonor) · Sam Greene, SFZ kinwie · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (사이드스틱은 01 의 녹음)
- **12 프랑스 어쿠스틱** — [Tchimera Drum Kit](https://github.com/michaelwillis/tchimera-drum-kit) · 녹음 Vincent “Tchackpoum” Sermone, Michael Willis · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- **13 블랙 록** — AVL Drumkits 「Black Pearl」 · Glen MacArthur (bandshed.net) · [avldrums.lv2](https://github.com/x42/avldrums.lv2) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- **14 레드 록** — AVL Drumkits 「Red Zeppelin」 · Glen MacArthur (bandshed.net) · [avldrums.lv2](https://github.com/x42/avldrums.lv2) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- **15 블론드 재즈** — AVL Drumkits 「Blonde Bop」 · Glen MacArthur (bandshed.net) · [avldrums.lv2](https://github.com/x42/avldrums.lv2) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- **16 블론드 재즈 · 핫로드** — AVL Drumkits 「Blonde Bop Hot Rod」 · Glen MacArthur (bandshed.net) · [avldrums.lv2](https://github.com/x42/avldrums.lv2) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- **17 팝 스탠더드** — FluidR3 / FluidR3Mono (Frank Wen 2000–2002·2008, Michael Cowgill 2014–16) · [npm @librescore/sf3 0.8.0](https://www.npmjs.com/package/@librescore/sf3) · MIT
- **18 파워 록** — FluidR3 / FluidR3Mono (Frank Wen 2000–2002·2008, Michael Cowgill 2014–16) · [npm @librescore/sf3 0.8.0](https://www.npmjs.com/package/@librescore/sf3) · MIT
- **19 전자 드럼** — FluidR3 / FluidR3Mono (Frank Wen 2000–2002·2008, Michael Cowgill 2014–16) · [npm @librescore/sf3 0.8.0](https://www.npmjs.com/package/@librescore/sf3) · MIT
- **20 TR-808** — FluidR3 / FluidR3Mono (Frank Wen 2000–2002·2008, Michael Cowgill 2014–16) · [npm @librescore/sf3 0.8.0](https://www.npmjs.com/package/@librescore/sf3) · MIT

FluidR3 의 MIT 허락문: https://github.com/musescore/MuseScore/blob/master/share/sound/FluidR3Mono_License.md

### 세트마다 쓴 녹음(가장 센 층)

- 01　kick `kickmic_kick_snon_vl4_rr1.flac`, snare `snaremic_snare_center_vl35.flac`, rim `oh_snare_rimshot_vl12.flac`, side `oh_snare_crossstick_vl16.flac`, closed `oh_hh_closed_vl4_rr1.flac`, foot `oh_hh_pedal_vl3_rr1.flac`, open `oh_hh_open_vl4_rr1.flac`, half `oh_hh_half_vl4_rr1.flac`, tom1 `oh_htom_center_vl16.flac`, tom3 `oh_ltom_center_vl16.flac`, crash `oh_crash_crash_vl3_rr1.flac`, ride `oh_ride_ride_vl3_rr1.flac`, bell `oh_ride_bell_vl3_rr1.flac`
- 02　kick `k_vl14_rr1.flac`, snare `sn_center_vl10_rr1.flac`, rim `sn_rims_vl6_rr1.flac`, side `sn_ss_vl4_rr1.flac`, closed `ht_cl_vl6_rr1.flac`, foot `ht_chik_vl5_rr1.flac`, open `ht_open_vl6_rr1.flac`, half `ht_ho_vl4_rr1.flac`, tom1 `t14_vl6_rr1.flac`, tom2 `t15_vl7_rr1.flac`, tom3 `t18_vl8_rr1.flac`, crash `cr_vl5_rr1.flac`, ride `rd_vl10_rr1.flac`, bell `rd_bl_vl4_rr1.flac`
- 03　kick `ks_vl6_rr1.wav`, snare `sc_vl6_rr2.wav`, rim `se_vl5_rr2.wav`, side `ss_vl4_rr2.wav`, closed `hc_vl4_rr2.wav`, foot `hf_vl3_rr2.wav`, open `ho_vl5_rr2.wav`, half `hh_vl4_rr2.wav`, tom1 `th_vl5_rr2.wav`, tom2 `tm_vl5_rr2.wav`, tom3 `tl_vl5_rr2.wav`, crash `oh_crash_crash_vl3_rr1.flac`, ride `oh_ride_ride_vl3_rr1.flac`
- 04　kick `marching_kick_vl21_rr1_beater.wav`, snare `snare_hit_vl12_rr1_top.wav`, rim `snare_edge_vl10_rr1_top.wav`, side `snare_dig_vl10_rr1_top.wav`, closed `hh_closed_vl12_rr1.wav`, foot `hh_foot_vl7_rr1.wav`, open `hh_open_vl14_rr1.wav`, half `hh_half_vl9_rr1.wav`, tom1 `tom_vhi_vl9_rr1.wav`, tom2 `tom_mhi_vl8_rr1.wav`, tom3 `tom_floor_vl12_rr1.wav`, crash `crash_vl12_rr1.wav`, ride `ride_vl15_rr1.wav`
- 05　kick `kick_clean_vl8_rr1.flac`, snare `s14_center_vl8_rr1.flac`, rim `s14_rimshot_vl6_rr1.flac`, side `s14_sstick_vl6_rr1.flac`, closed `hh_closed_tip_vl7_rr1.flac`, foot `hh_footchik_vl6_rr1.flac`, open `hh_open_tip_vl7_rr1.flac`, half `hh_half_tip_vl6_rr1.flac`, tom1 `s13_tom_clean_vl7_rr1.flac`, tom2 `s14_tom_clean_vl6_rr1.flac`, tom3 `s22_tom_clean_vl7_rr1.flac`, crash `cr_edge_vl4_rr1.flac`, ride `ride_bow_vl8_rr1.flac`, bell `ride_bell_vl6_rr1.flac`
- 06　kick `kick_OH_P_6.flac`, snare `snare_OH_F_1.flac`, rim `snare2_OH_F_12.flac`, side `snareStick_OH_F_9.flac`, closed `hihatClosed_OH_F_5.flac`, foot `hihatFoot_OH_MP_1.flac`, open `hihatOpen_OH_FF_4.flac`, half `hihatSemiOpen4_OH_F_1.flac`, tom1 `hiTom_OH_F_8.flac`, tom3 `loTom_OH_PP_6.flac`, crash `crash1_OH_FF_2.flac`, ride `ride1_OH_FF_2.flac`, bell `ride1Bell_OH_F_1.flac`
- 07　kick `22-Kdrum_with_contact-Kdrum_front.flac`, snare `46-Snare-Snare_top.flac`, side `10-Snare_rim-OHL.flac`, closed `18-Hihat_closed-OHL.flac`, foot `6-Hihat_foot-Hihat.flac`, open `13-Hihat_open-OHL.flac`, half `12-Hihat_semi_open-OHL.flac`, tom1 `22-Tom1-Tom1.flac`, tom2 `18-Tom2-Tom2.flac`, tom3 `18-Tom3-Tom3.flac`, crash `10-Crash_left_shank-OHL.flac`, ride `11-Ride_tip-OHL.flac`, bell `10-Ride_tip_bell-OHL.flac`
- 08　kick `26-KdrumR-KdrumR.flac`, snare `55-Snare-Snare_top.flac`, closed `22-HihatClosed-OHL.flac`, open `18-HihatOpen-OHL.flac`, tom1 `9-Tom1-Tom1.flac`, tom2 `10-Tom2-Tom2.flac`, tom3 `11-Tom4-Tom4.flac`, crash `7-CrashL-OHL.flac`, ride `9-RideR-OHL.flac`, bell `8-RideRBell-OHL.flac`, side `oh_snare_crossstick_vl16.flac`
- 09　kick `-Bottom_Black_D2_50_two-LN2C.flac`, snare `-TopOne_Black_D2_50_three-WJFF.flac`, side `TopOne_Black_D2_50_two-UWYS.flac`, closed `OH_A2_30_one-PF2U.flac`, foot `OH_E2_10_five-CQME.flac`, open `OH_F2_30_two-JQDP.flac`, half `OH_G2_30_three-3SVV.flac`, tom1 `-TopOne_D3_30_one-XPRP.flac`, tom2 `-TopOne_D3_30_two-1O11.flac`, tom3 `-TopOne_D3_30_two-R7DP.flac`, crash `OH_D3_30_one-W5TF.flac`, ride `OH_D3_30_two-LZL0.flac`, bell `OH_E3_10_three-SDWM.flac`
- 10　kick `kick20.wav`, snare `snare-top33.wav`, rim `rimshot16.wav`, side `sidestick24.wav`, closed `chh35.wav`, foot `fhh17.wav`, open `hohh34.wav`, half `hchh39.wav`, tom1 `small-tom32.wav`, tom2 `medium-tom34.wav`, tom3 `large-tom36.wav`, crash `crash25.wav`, ride `ride-mid-in17.wav`, bell `ride-bell12.wav`
- 11　kick `KickSamples#7.flac`, snare `SnareRightHand#8.flac`, closed `HHClosed#8.flac`, foot `HHPedal#4.flac`, open `HHOpenTip#2.flac`, half `HHHalfOpen#7.flac`, tom1 `TomHigh#3.flac`, tom3 `TomLow#6.flac`, crash `CrashClang#4.flac`, ride `Ride#3.flac`, bell `RideBell#3.flac`, side `oh_snare_crossstick_vl16.flac`
- 12　kick `kick_prem_damp_a_10.wav`, snare `snare_supr64_a_15.wav`, rim `snare_supr64_rim_a_12.wav`, side `snare_supr64_ss_a_12.wav`, closed `black_cortex_hihat_clo_bow_a_09.wav`, foot `black_cortex_hihat_ped_a_08.wav`, open `black_cortex_hihat_op_4_edg_a_09.wav`, half `black_cortex_hihat_op_2_edg_a_10.wav`, tom1 `black_cortex_tom_12_ctr_a_10.wav`, tom2 `black_cortex_tom_14_ctr_a_09.wav`, tom3 `black_cortex_floor_tom_18_ctr_a_09.wav`, crash `crash_15_sabi_edg_a_05.wav`, ride `ride_istanbul_agop_sigature_bow_a_08.wav`, bell `ride_istanbul_agop_sigature_bell_a_07.wav`
- 13　kick `36-Kick-05`, snare `38-Snare-05`, rim `40-SnareEdge-05`, side `37-SideStick-05`, closed `42-HatClosed-05`, foot `44-HatPedal-05`, open `48-HatSwish-05`, half `46-HatSemi-05`, tom1 `45-Tom-05`, tom3 `41-FloorTom-05`, crash `49-Crash1-05`, ride `51-RideTip-05`, bell `53-RideBell-05`
- 14　kick `36-Kick-05`, snare `38-Snare-05`, rim `40-SnareEdge-05`, side `37-Sidestick-05`, closed `42-HatClosed-05`, foot `44-HatPedal-05`, open `48-HatSwish-05`, half `46-HatSemi-05`, tom1 `45-Tom-05`, tom3 `41-FloorTom-05`, crash `49-Crash1-05`, ride `51-RideTip-05`, bell `53-RideBell-05`
- 15　kick `36-Kick-05`, snare `38-Snare-05`, rim `40-SnareEdge-05`, side `37-SideStick-05`, closed `42-HatClosed-05`, foot `44-HatPedal-05`, open `48-HatSwish-05`, half `46-HatSemi-05`, tom1 `45-Tom-05`, tom3 `41-FloorTom-05`, crash `49-Crash1-05`, ride `51-RideTip-05`, bell `53-RideBell-05`
- 16　kick `36-Kick-05`, snare `38-Snare-05`, rim `40-SnareEdge-05`, side `37-SideStick-05`, closed `42-HatClosed-05`, foot `44-HatPedal-05`, open `48-HatSwish-05`, half `46-HatSemi-05`, tom1 `45-Tom-05`, tom3 `41-FloorTom-05`, crash `49-Crash1-05`, ride `51-RideTip-05`, bell `53-RideBell-05`
- 17　side `Rim Tap(L)`, snare `Std Snr 1(L)`, crash `Crsh 1(L)`, bell `BellRide(R)`, ride `Ride1(L)`, kick `Std Kick(L)`, tom3 `Flr Studio(L)`, tom2 `Md Studio(L)`, tom1 `Hi Studio(L)`, closed `Hi-Hat Closed(L)`, foot `Hi-Hat Foot(L)`, open `Hi-Hat Half-Open(L)`
- 18　side `Rim Tap(L)`, snare `Power Snare 1(L)`, tom3 `Tom Floor(L)`, tom2 `Tom Med(L)`, tom1 `Tom Hi(L)`, crash `Crsh 1(L)`, bell `BellRide(R)`, ride `Ride1(L)`, kick `Power Bass Drum 2(L`, closed `Hi-Hat Closed(L)`, foot `Hi-Hat Foot(L)`, open `Hi-Hat Half-Open(L)`
- 19　side `Rim Tap(L)`, snare `Electronic Snr 1(L)`, kick `Elec Kick2(L)`, tom3 `ElectTom(L)`, tom2 `ElectTom(L)`, tom1 `ElectTom(L)`, crash `Crsh 1(L)`, bell `BellRide(R)`, ride `Ride1(L)`, closed `Hi-Hat Closed(L)`, foot `Hi-Hat Foot(L)`, open `Hi-Hat Half-Open(L)`
- 20　side `Rim Tap(L)`, crash `Crsh 1(L)`, bell `BellRide(R)`, ride `808 Ride`, kick `808 Kick 2`, snare `808 Snare 1`, closed `808 Closed Hat`, tom3 `808 Tom 2`, foot `808 Open Hat`, open `808 Open Hat`, tom2 `808 Tom 4`, tom1 `808 Tom 6`
