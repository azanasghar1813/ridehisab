import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models.dart';
import '../storage_sync.dart';
import '../theme.dart';

class SettingsTab extends StatefulWidget {
  final AppSettings settings;
  final double totalKm;
  final ({double avg, double litres, int km})? actualAvgInfo;
  final AppColors c;
  final String themeMode;
  final ValueChanged<String> onThemeChanged;
  final Future<void> Function(AppSettings) onSaveSettings;
  final Future<void> Function(String jsonRaw) onRestoreBackup;
  final void Function(String msg) onToast;

  const SettingsTab({
    super.key,
    required this.settings,
    required this.totalKm,
    required this.actualAvgInfo,
    required this.c,
    required this.themeMode,
    required this.onThemeChanged,
    required this.onSaveSettings,
    required this.onRestoreBackup,
    required this.onToast,
  });

  @override
  State<SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends State<SettingsTab> {
  late TextEditingController petrolCtrl;
  late TextEditingController avgCtrl;
  late TextEditingController commCtrl;
  late TextEditingController targetCtrl;
  late TextEditingController walletCtrl;
  late TextEditingController oilCtrl;
  late TextEditingController lastOilCtrl;
  bool saving = false;

  @override
  void initState() {
    super.initState();
    petrolCtrl = TextEditingController(text: '${widget.settings.petrolPrice}');
    avgCtrl = TextEditingController(text: '${widget.settings.bikeAvg}');
    commCtrl = TextEditingController(text: '${widget.settings.commissionPct}');
    targetCtrl = TextEditingController(text: '${widget.settings.monthlyTarget}');
    walletCtrl = TextEditingController(text: '${widget.settings.walletBalance.round()}');
    oilCtrl = TextEditingController(text: '${widget.settings.oilChangeKm}');
    lastOilCtrl = TextEditingController(text: '${widget.settings.lastOilChangeKm.round()}');
  }

  @override
  void dispose() {
    petrolCtrl.dispose();
    avgCtrl.dispose();
    commCtrl.dispose();
    targetCtrl.dispose();
    walletCtrl.dispose();
    oilCtrl.dispose();
    lastOilCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit({double? overrideAvg, double? overrideLastOil}) async {
    setState(() => saving = true);
    final walletVal = double.tryParse(walletCtrl.text) ?? widget.settings.walletBalance;
    final updated = widget.settings.copyWith(
      petrolPrice: int.tryParse(petrolCtrl.text) ?? widget.settings.petrolPrice,
      bikeAvg: overrideAvg ?? double.tryParse(avgCtrl.text) ?? widget.settings.bikeAvg,
      commissionPct: double.tryParse(commCtrl.text) ?? widget.settings.commissionPct,
      monthlyTarget: int.tryParse(targetCtrl.text) ?? widget.settings.monthlyTarget,
      oilChangeKm: int.tryParse(oilCtrl.text) ?? widget.settings.oilChangeKm,
      lastOilChangeKm: overrideLastOil ?? double.tryParse(lastOilCtrl.text) ?? widget.settings.lastOilChangeKm,
      walletBalance: walletVal,
      walletUpdatedAt: walletVal != widget.settings.walletBalance ? DateTime.now().millisecondsSinceEpoch : widget.settings.walletUpdatedAt,
    );
    await widget.onSaveSettings(updated);
    if (mounted) setState(() => saving = false);
  }

  Future<void> _showRestoreDialog() async {
    final ctrl = TextEditingController();
    final raw = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Restore Backup'),
        content: TextField(
          controller: ctrl,
          maxLines: 5,
          decoration: const InputDecoration(hintText: 'Paste backup JSON here...'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, ctrl.text), child: const Text('Restore')),
        ],
      ),
    );
    if (raw != null && raw.trim().isNotEmpty) {
      await widget.onRestoreBackup(raw);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final p = double.tryParse(petrolCtrl.text) ?? 314;
    final a = double.tryParse(avgCtrl.text) ?? 50;
    final fuelPerKm = a > 0 ? p / a : 0;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
      children: [
        Text('Settings — Rates', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: c.text)),
        const SizedBox(height: 12),

        // Appearance
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Appearance', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
              const SizedBox(height: 10),
              Row(
                children: [
                  ('light', 'Light', Icons.light_mode_outlined),
                  ('dark', 'Dark', Icons.dark_mode_outlined),
                  ('auto', 'Auto', Icons.smartphone_outlined),
                ].map((t) {
                  final active = widget.themeMode == t.$1;
                  return Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: InkWell(
                        onTap: () => widget.onThemeChanged(t.$1),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          decoration: BoxDecoration(
                            color: active ? c.accent : c.surface2,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(t.$3, size: 16, color: active ? Colors.white : c.text),
                              const SizedBox(width: 5),
                              Text(t.$2, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: active ? Colors.white : c.text)),
                            ],
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Rates Form
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _field('Petrol Price (Rs / litre)', petrolCtrl, c),
              const SizedBox(height: 12),
              _field('Bike Average (km / litre)', avgCtrl, c),
              if (widget.actualAvgInfo != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(12)),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          'Calculated: ${widget.actualAvgInfo!.avg} km/L (${widget.actualAvgInfo!.km} km / ${widget.actualAvgInfo!.litres} L)',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: c.dim),
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          avgCtrl.text = '${widget.actualAvgInfo!.avg}';
                          _submit(overrideAvg: widget.actualAvgInfo!.avg);
                        },
                        child: Text('Use ${widget.actualAvgInfo!.avg}', style: TextStyle(fontWeight: FontWeight.w800, color: c.accent)),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 12),
              _field('inDrive Commission + GST (%)', commCtrl, c),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: _field('Monthly Target (Rs)', targetCtrl, c)),
                  const SizedBox(width: 10),
                  Expanded(child: _field('inDrive Wallet (Rs)', walletCtrl, c)),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: _field('Oil Interval (km)', oilCtrl, c)),
                  const SizedBox(width: 10),
                  Expanded(child: _field('Last Oil (km)', lastOilCtrl, c)),
                ],
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  icon: Icon(Icons.build_outlined, size: 16, color: c.text),
                  label: Text('Just Changed Oil (Reset at ${widget.totalKm.round()} km)', style: TextStyle(color: c.text, fontWeight: FontWeight.w700)),
                  onPressed: () {
                    final r = widget.totalKm.roundToDouble();
                    lastOilCtrl.text = '${r.round()}';
                    _submit(overrideLastOil: r);
                  },
                ),
              ),
              const SizedBox(height: 10),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(12)),
                child: Text('Your fuel cost: ${fmt(fuelPerKm)} per km', style: TextStyle(fontWeight: FontWeight.w700, color: c.text)),
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: c.accent, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                  onPressed: saving ? null : () => _submit(),
                  child: Text(saving ? 'Saving...' : 'Save Settings', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Local Phone Backup & Restore
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Phone Storage & Backup', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
              const SizedBox(height: 4),
              Text('100% offline — all rides & expenses stay saved on your phone.', style: TextStyle(fontSize: 12, color: c.dim)),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: Icon(Icons.copy_rounded, size: 15, color: c.text),
                      label: Text('Copy Backup', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: c.text)),
                      onPressed: () async {
                        final raw = await StorageSync.exportBackupJson();
                        await Clipboard.setData(ClipboardData(text: raw));
                        widget.onToast('Backup JSON copied to clipboard');
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: Icon(Icons.restore_rounded, size: 15, color: c.text),
                      label: Text('Restore', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: c.text)),
                      onPressed: _showRestoreDialog,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _field(String label, TextEditingController ctrl, AppColors c) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label.toUpperCase(), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.dim)),
        const SizedBox(height: 5),
        TextField(
          controller: ctrl,
          keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
          style: TextStyle(color: c.text, fontWeight: FontWeight.w700, fontSize: 15),
          decoration: InputDecoration(
            filled: true,
            fillColor: c.bg,
            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
          ),
        ),
      ],
    );
  }
}
