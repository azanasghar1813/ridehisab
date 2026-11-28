import 'package:flutter/material.dart';
import '../models.dart';
import '../storage_sync.dart';
import '../theme.dart';

class RideCard extends StatefulWidget {
  final Ride ride;
  final AppSettings settings;
  final AppColors c;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  const RideCard({
    super.key,
    required this.ride,
    required this.settings,
    required this.c,
    this.onEdit,
    this.onDelete,
  });

  @override
  State<RideCard> createState() => _RideCardState();
}

class _RideCardState extends State<RideCard> {
  bool confirming = false;

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final r = widget.ride;
    final calc = calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, widget.settings);
    final isTemp = StorageSync.isTempId(r.id);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: c.border.withValues(alpha: 0.5)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 6,
                      children: [
                        Text(
                          fmtSigned(calc.net),
                          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: c.text),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: calc.isGood ? c.profit.withValues(alpha: 0.14) : c.loss.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            calc.verdict,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: calc.isGood ? c.profit : c.loss,
                            ),
                          ),
                        ),
                        if (isTemp)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                            decoration: BoxDecoration(
                              color: c.amber.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'Pending',
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: c.amber),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Fare ${fmt(r.fare)} · ${r.tripKm} km${r.pickupKm > 0 ? ' + ${r.pickupKm} pickup' : ''}${r.durationMin > 0 ? ' · ${r.durationMin} min' : ''}',
                      style: TextStyle(fontSize: 13, color: c.dim),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text('${fmt(calc.perKm)}/km', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: c.dim)),
                  if (calc.perHour != null)
                    Text('${fmt(calc.perHour!)}/hr', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: c.dim)),
                ],
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Commission −${fmt(calc.commission)} · Petrol −${fmt(calc.fuel)}${r.pickupKm > 0 ? ' (${fmt(calc.deadCost)} on pickup)' : ''}',
            style: TextStyle(fontSize: 12, color: c.dim),
          ),
          if (r.note.isNotEmpty) ...[
            const SizedBox(height: 4),
            Row(
              children: [
                Icon(Icons.location_on_outlined, size: 14, color: c.dim),
                const SizedBox(width: 4),
                Expanded(child: Text(r.note, style: TextStyle(fontSize: 12, color: c.text))),
              ],
            ),
          ],
          if (widget.onEdit != null || widget.onDelete != null) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                if (widget.onEdit != null)
                  _SmallBtn(icon: Icons.edit_outlined, label: 'Edit', c: c, onTap: widget.onEdit!),
                if (widget.onEdit != null && widget.onDelete != null) const SizedBox(width: 8),
                if (widget.onDelete != null && !confirming)
                  _SmallBtn(
                    icon: Icons.delete_outline,
                    label: 'Delete',
                    c: c,
                    color: c.loss,
                    onTap: () => setState(() => confirming = true),
                  ),
                if (widget.onDelete != null && confirming) ...[
                  Text('Sure? ', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.loss)),
                  InkWell(
                    onTap: () {
                      setState(() => confirming = false);
                      widget.onDelete!();
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(color: c.loss, borderRadius: BorderRadius.circular(8)),
                      child: const Text('Yes', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.white)),
                    ),
                  ),
                  const SizedBox(width: 6),
                  InkWell(
                    onTap: () => setState(() => confirming = false),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(8)),
                      child: Text('No', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.text)),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _SmallBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final AppColors c;
  final Color? color;
  final VoidCallback onTap;

  const _SmallBtn({required this.icon, required this.label, required this.c, this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(8)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: color ?? c.text),
            const SizedBox(width: 4),
            Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color ?? c.text)),
          ],
        ),
      ),
    );
  }
}
