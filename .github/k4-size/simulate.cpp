// Offline projection only. Same paired ranks, thresholds and 4,096 draws as precision.mjs.
// Store the multiplicity of every block instead of expanding repeated observations.
#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#include <future>
#include <iostream>
#include <numeric>
#include <vector>
using namespace std;
using Ns = int64_t;
constexpr int draws = 4096, experiments = 512, tile = 32;
constexpr array<int,3> sizes = {10,20,50};
struct Pair { Ns ns[2][11]; };
using Series = vector<Pair>;
struct Stream {
    uint32_t state;
    int draw(int limit) {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        return int((uint64_t(state)*limit)>>32);
    }
};
struct Weights {
    int size, blocks;
    vector<uint16_t> w;
    Weights(int n, int b):size(b),blocks(n/b),w(blocks*draws) {
        assert(n%b==0 && blocks<=12800);
        Stream rng{0x4b340001u ^ uint32_t(n) ^ uint32_t(b)};
        for(int i=0;i<draws;i++) {
            auto dst=w.data()+(i/tile)*blocks*tile+(i%tile);
            for(int k=0;k<blocks;k++) dst[rng.draw(blocks)*tile]++;
        }
    }
};
struct Item { Ns value; int index; };
using Sorted = vector<Item>;
using Values = array<Ns,draws>;
using Band = array<Ns,2>;
Ns excess(Ns ref,Ns test,int col) {
    return 20*(test-ref)-(col==0 ? 60000000LL : max(5LL*ref,6000000LL));
}

// Start the weighted nearest-rank search at its unweighted index. The prefix
// multiplicities for all the draws in a tile can be counted in parallel.
void ranks(const Sorted& s, int k, const Weights& wt, Values& out) {
    int n=int(s.size());
    assert(k>0 && k<=n);
    vector<int> offsets(n),counts(wt.blocks);
    for(int i=0;i<n;i++) {
        int block=s[i].index/wt.size;
        offsets[i]=block*tile;
        if(i>=k) counts[block]++;
    }
    vector<pair<int,int>> nonempty;
    for(int b=0;b<wt.blocks;b++) if(counts[b]) nonempty.emplace_back(b*tile,counts[b]);
    for(int r=0;r<draws;r+=tile) {
        const auto* w=wt.w.data()+r*wt.blocks;
        int above[tile]={};
        for(auto [off,num]:nonempty) {
            for(int j=0;j<tile;j++) above[j]+=w[off+j]*num;
        }
        for(int j=0;j<tile;j++) {
            int i=k, remain=n-above[j]-k;
            if(remain>=0) {
                do {
                    assert(i>0);
                    remain-=w[offsets[--i]+j];
                } while(remain>=0);
            } else {
                while(true) {
                    assert(i<n);
                    remain+=w[offsets[i]+j];
                    if(remain>=0) break;
                    i++;
                }
            }
            out[r+j]=s[i].value;
        }
    }
}
struct Check {
    Ns point;
    array<Band,3> bands;
};
bool evaluate(const Series& data, const vector<Weights>& weights, Ns delay, vector<Check>* trace=nullptr) {
    const int n=int(data.size());
    bool ok=true;
    Sorted arms[2];
    for(auto& s:arms) s.resize(n);
    for(int c=0;c<11;c++) {
        for(int a=0;a<2;a++) {
            auto& s=arms[a];
            for(int i=0;i<n;i++) s[i]={data[i].ns[a][c],i};
            sort(s.begin(),s.end(),[](Item x,Item y){return x.value<y.value;});
        }
        for(int k:{19*n/20,n/2}) {
            const bool affected=c==0 || c==5;
            Check ck{};
            ck.point=excess(arms[0][k-1].value,arms[1][k-1].value,c);
            ok=ok && ck.point<=0 && (!affected || ck.point+20*delay>0);
            if(!ok && !trace) return false;
            for(int b=0;b<3;b++) {
                Values ref,test,delta;
                ranks(arms[0],k,weights[b],ref);
                ranks(arms[1],k,weights[b],test);
                int over=0, missed=0;
                for(int r=0;r<draws;r++) {
                    delta[r]=excess(ref[r],test[r],c);
                    over+=delta[r]>0;
                    missed+=delta[r]+20*delay<=0;
                }
                // Rank 3994 <= 0 and (for the negative) rank 103 + shift > 0.
                ok=ok && over<=102 && (!affected || missed<=102);
                if(!ok && !trace) return false;
                if(trace) {
                    sort(delta.begin(),delta.end());
                    ck.bands[b]={delta[102],delta[3993]};
                }
            }
            if(trace) trace->push_back(ck);
        }
    }
    return ok;
}
Series outer(const Series& raw,int n,int size,Stream& rng) {
    assert(raw.size()%size==0 && n%size==0);
    Series out(n);
    for(int i=0;i<n;i+=size) {
        int code=rng.draw(2*int(raw.size())/size);
        for(int j=0;j<size;j++) {
            out[i+j]=raw[(code/2)*size+j];
            if(code%2) swap(out[i+j].ns[0],out[i+j].ns[1]);
        }
    }
    return out;
}
vector<Weights> prepare(int n) {
    vector<Weights> result;
    result.reserve(3);
    for(int b:sizes) result.emplace_back(n,b);
    return result;
}
void show(const Series& data,const vector<Weights>& weights,Ns delay) {
    vector<Check> trace;
    bool ok=evaluate(data,weights,delay,&trace);
    assert(ok==evaluate(data,weights,delay));
    cout<<"check "<<ok;
    for(const auto& ck:trace) {
        cout<<" "<<ck.point;
        for(auto band:ck.bands) cout<<" "<<band[0]<<" "<<band[1];
    }
    cout<<endl;
}
int main() {
    ios::sync_with_stdio(false);
    int m;
    Ns delay;
    cin>>m>>delay;
    assert(cin && (m==1000||m==2000||m==4000) && delay>=20000000 && delay<1000000000);
    Series raw(m);
    for(auto& pair:raw) for(auto& arm:pair.ns) for(auto& x:arm) {
        cin>>x;
        assert(cin && x>0 && x<1000000000000LL);
    }
    // Differential controls on the original and one generated series.
    const auto check=prepare(m);
    show(raw,check,delay);
    Stream test{0x38cf410bu};
    show(outer(raw,m,50,test),check,delay);
    int n;
    while(cin>>n) {
        assert(n>=m && n<=128000 && n%100==0);
        const auto weights=prepare(n);
        array<future<int>,3> trials;
        for(int b=0;b<3;b++) trials[b]=async(launch::async,[&,b] {
            Stream gen{0x91b752e3u ^ uint32_t(sizes[b]) ^ uint32_t(n)};
            int passed=0;
            for(int j=0;j<experiments;j++)
                passed+=evaluate(outer(raw,n,sizes[b],gen),weights,delay);
            return passed;
        });
        int worst=experiments;
        cout<<"trial "<<n;
        for(auto& job:trials) {
            int count=job.get();
            worst=min(worst,count);
            cout<<" "<<count;
        }
        cout<<endl;
        if(100*worst>=95*experiments) break;
    }
}
