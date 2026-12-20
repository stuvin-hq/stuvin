/**
 * Retail Products Catalog Screen for STUVIN Mobile App
 *
 * Browse studio merchandise, equipment, grip socks, and accessories.
 */

import { useEffect, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  StyleSheet,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { tenantService } from '../services/tenant'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface ProductsCatalogScreenProps {
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
  onBack?: () => void
}

interface ProductItem {
  id: string
  name: string
  description?: string | null | undefined
  price: number
  currency?: string | null | undefined
  category?: string | null | undefined
  inStock?: boolean | null | undefined
  imageEmoji?: string | undefined
}

export function ProductsCatalogScreen({ onNavigate, onBack }: ProductsCatalogScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const { l, dateLocale } = useLanguage()
  const activeTenant = tenantService.getActiveTenant()
  const [loading, setLoading] = useState<boolean>(true)
  const [products, setProducts] = useState<ProductItem[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  async function loadProducts() {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await mobileApiClient.portal.getProducts()
      if (!Array.isArray(res.products)) throw new Error('Invalid product response')
      setProducts(res.products.map((p) => ({ ...p })))
    } catch {
      setProducts([])
      setLoadError(l('Không thể tải sản phẩm. Vui lòng thử lại.', 'Unable to load products. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadProducts()
  }, [])

  function handleBuyProduct(product: ProductItem) {
    if (!product.inStock) return
    if (activeTenant?.id) {
      onNavigate('ConversationDetail', { organizationId: activeTenant.id })
    } else {
      onNavigate('CustomerInbox')
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc' }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: isDarkMode ? '#1e293b' : '#ffffff',
            borderBottomColor: isDarkMode ? '#334155' : '#e2e8f0',
          },
        ]}
      >
        <View style={styles.headerRow}>
          {onBack && (
            <Pressable
              onPress={onBack}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={l('Quay lại', 'Back')}
              style={[
                styles.backBtn,
                {
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: isDarkMode ? '#334155' : '#e2e8f0',
                  backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              ]}
            >
              <Text style={[styles.backText, { color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 22 }]}>‹</Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
              {l('Cửa Hàng Studio', 'Studio Shop')}
            </Text>
            <Text style={[styles.headerSub, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
              {activeTenant?.name || l('Chưa chọn studio', 'No studio selected')}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadProducts} />}
      >
        {loadError && <Text style={styles.messageText}>{loadError}</Text>}
        {!loading && !loadError && products.length === 0 && (
          <View style={styles.emptyBox}>
            <View style={{ marginBottom: 10 }}>
              <StuvinIcon
                name={activeTenant ? 'ShoppingBag' : 'MapPin'}
                size={36}
                color="#4f46e5"
              />
            </View>
            <Text style={[styles.emptyTitle, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
              {activeTenant
                ? l('Studio hiện chưa đăng bán sản phẩm', 'No products listed yet')
                : l('Bạn chưa tham gia studio nào', "You haven't joined any studio yet")}
            </Text>
            <Text style={[styles.messageText, { paddingVertical: 6 }]}>
              {activeTenant
                ? l(
                    'Các sản phẩm và phụ kiện do studio cung cấp sẽ hiển thị tại đây.',
                    'Products and accessories offered by your studio will appear here.',
                  )
                : l(
                    'Khám phá và kết nối với một studio trên STUVIN để xem cửa hàng sản phẩm.',
                    'Discover and join a studio on STUVIN to browse their retail catalog.',
                  )}
            </Text>
            {!activeTenant && (
              <Pressable
                onPress={() => onNavigate('DiscoverStudios')}
                style={styles.discoverBtn}
              >
                <Text style={styles.discoverBtnText}>{l('Khám phá studio', 'Discover studios')}</Text>
              </Pressable>
            )}
          </View>
        )}
        {products.map((product) => (
          <View
            key={product.id}
            style={[
              styles.productCard,
              {
                backgroundColor: isDarkMode ? '#1e293b' : '#ffffff',
                borderColor: isDarkMode ? '#334155' : '#e2e8f0',
              },
            ]}
          >
            <View style={styles.cardTop}>
              <View style={[styles.imageEmojiBox, { backgroundColor: isDarkMode ? '#312e81' : '#ede9fe' }]}>
                <StuvinIcon name="ShoppingBag" size={28} color="#4f46e5" />
              </View>

              <View style={{ flex: 1 }}>
                <View style={styles.categoryBadge}>
                  <Text style={styles.categoryText}>{product.category || l('Phụ kiện', 'Accessories')}</Text>
                </View>
                <Text style={[styles.productName, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
                  {product.name}
                </Text>
                <Text style={[styles.productPrice, { color: '#4f46e5' }]}>
                  {product.price.toLocaleString(dateLocale)} {product.currency || 'VND'}
                </Text>
              </View>
            </View>

            <Text style={[styles.productDesc, { color: isDarkMode ? '#cbd5e1' : '#475569' }]}>
              {product.description}
            </Text>

            <View style={styles.cardActions}>
              <View style={styles.stockBadge}>
                <Text style={styles.stockText}>
                  {product.inStock ? l('✓ Còn hàng', '✓ In stock') : l('Hết hàng', 'Out of stock')}
                </Text>
              </View>

              <Pressable
                onPress={() => handleBuyProduct(product)}
                disabled={!product.inStock}
                style={[styles.buyNowBtn, !product.inStock && { opacity: 0.5 }]}
              >
                <Text style={styles.buyNowText}>
                  {l('Liên hệ studio để mua', 'Contact studio to purchase')}
                </Text>
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    marginRight: 10,
    padding: 4,
  },
  backText: {
    fontSize: 18,
    color: '#4f46e5',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  messageText: {
    color: '#64748b',
    textAlign: 'center',
    paddingVertical: 24,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  discoverBtn: {
    marginTop: 14,
    backgroundColor: '#4f46e5',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 20,
  },
  discoverBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  productCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  imageEmojiBox: {
    width: 60,
    height: 60,
    borderRadius: 14,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ede9fe',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  categoryText: {
    color: '#4f46e5',
    fontSize: 10,
    fontWeight: '700',
  },
  productName: {
    fontSize: 15,
    fontWeight: '700',
  },
  productPrice: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  productDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 10,
  },
  stockBadge: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stockText: {
    color: '#15803d',
    fontSize: 11,
    fontWeight: '700',
  },
  buyNowBtn: {
    backgroundColor: '#4f46e5',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  buyNowText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
})
