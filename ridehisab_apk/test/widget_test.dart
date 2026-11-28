import 'package:flutter_test/flutter_test.dart';
import 'package:ridehisab_apk/main.dart';

void main() {
  testWidgets('RideHisabApp builds smoke test', (WidgetTester tester) async {
    await tester.pumpWidget(const RideHisabApp());
    expect(find.text("TODAY'S NET PROFIT · TODAY"), findsOneWidget);
  });
}
