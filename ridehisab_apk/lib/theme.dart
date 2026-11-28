import 'package:flutter/material.dart';

class AppColors {
  final Color bg;
  final Color surface;
  final Color surface2;
  final Color text;
  final Color dim;
  final Color border;
  final Color accent;
  final Color profit;
  final Color loss;
  final Color amber;
  final Color heroBg;
  final Color heroText;
  final Color heroDim;
  final Color heroProfit;

  const AppColors({
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.text,
    required this.dim,
    required this.border,
    required this.accent,
    required this.profit,
    required this.loss,
    required this.amber,
    required this.heroBg,
    required this.heroText,
    required this.heroDim,
    required this.heroProfit,
  });

  static const light = AppColors(
    bg: Color(0xFFF4F6F4),
    surface: Color(0xFFFFFFFF),
    surface2: Color(0xFFEDF1ED),
    text: Color(0xFF111814),
    dim: Color(0xFF5E6B61),
    border: Color(0xFFDCE3DC),
    accent: Color(0xFF65A30D),
    profit: Color(0xFF4D7C0F),
    loss: Color(0xFFDC2626),
    amber: Color(0xFFD97706),
    heroBg: Color(0xFFF5E8D5),
    heroText: Color(0xFF1F1812),
    heroDim: Color(0xFF6E5A47),
    heroProfit: Color(0xFF2F6B12),
  );

  static const dark = AppColors(
    bg: Color(0xFF0B0F0C),
    surface: Color(0xFF1C2420),
    surface2: Color(0xFF232D27),
    text: Color(0xFFEEF3EE),
    dim: Color(0xFF9AA99E),
    border: Color(0xFF2E3A32),
    accent: Color(0xFF65A30D),
    profit: Color(0xFFA3E635),
    loss: Color(0xFFF87171),
    amber: Color(0xFFF5B544),
    heroBg: Color(0xFF060807),
    heroText: Color(0xFFF4F7F2),
    heroDim: Color(0xFF8FA393),
    heroProfit: Color(0xFFB6F09C),
  );
}
