// 收费配置。正式收款前必须完成 docs/09-收费与激活方案.md 的三件事：
// 1) 把支付宝收款二维码图片放到 extension/src/assets/pay-qr.png（替换占位图）
// 2) 部署订单/激活码服务端，把地址填到 LICENSE_API_URL（留空则走本地占位校验）
// 3) 在商店文案中明示价格与退款方式
export const PAYMENT = {
  priceYuanMonth: 29.9,
  qrImage: 'assets/pay-qr.png',
  // 例：'https://pay.example.com/api/verify'，POST { code } 返回 { ok, premiumUntil }
  licenseApiUrl: '',
};
